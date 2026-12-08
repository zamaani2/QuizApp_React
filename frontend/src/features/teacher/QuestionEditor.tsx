import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  AlignLeft,
  ArrowDown,
  ArrowUp,
  Calculator,
  CheckCircle2,
  FileText,
  GitCompareArrows,
  Hash,
  ListChecks,
  ListOrdered,
  Type,
  X,
} from 'lucide-react';
import { fetchTeacherQuizDetail, regradeQuizQuestion, saveQuestion } from '../../api/teacher';
import { ApiError, type QuestionDetailItem, type QuizDetailData } from '../../types';
import type { StudentQuestionResponse, StudentTakeQuestion } from '../../types/student';
import { Alert } from '../../components/common/Alert';
import { Button } from '../../components/common/Button';
import { LoadingSpinner } from '../../components/common/LoadingSpinner';
import { MathText } from '../../components/common/MathText';
import { QuestionContent } from '../../components/common/QuestionContent';
import { getQuestionType, type QuestionConfig } from '../../question-types';
import { insertMarkdownTable } from '../../utils/markdownTable';
import './QuestionEditor.css';
import '../student/student.css';

interface ChoiceDraft {
  id?: number;
  text: string;
  isCorrect: boolean;
}

interface MatchingPairDraft {
  id: string;
  left_id: string;
  right_id: string;
  left: string;
  right: string;
}

const QUESTION_TYPES = [
  { value: 'multiple_choice', label: 'Multiple choice', description: 'Choose one or more options.', icon: ListChecks },
  { value: 'true_false', label: 'True / False', description: 'Choose between two answers.', icon: CheckCircle2 },
  { value: 'short_answer', label: 'Short answer', description: 'Accept one or more text answers.', icon: Type },
  { value: 'fill_blank', label: 'Fill in the blank', description: 'Add answer fields to a sentence.', icon: AlignLeft },
  { value: 'matching', label: 'Matching', description: 'Connect related pairs.', icon: GitCompareArrows },
  { value: 'ordering', label: 'Ordering', description: 'Arrange items in the correct order.', icon: ListOrdered },
  { value: 'essay', label: 'Essay', description: 'Collect a longer written response.', icon: FileText },
  { value: 'numeric', label: 'Numeric', description: 'Check a number with tolerance, units, or sig figs.', icon: Hash },
  { value: 'math_expression', label: 'Math expression', description: 'Check algebraic or symbolic equivalence.', icon: Calculator },
] as const;

function isValidNumericInput(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  const fractionMatch = trimmed.match(
    /^([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?)\s*\/\s*([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?)$/
  );
  if (fractionMatch) {
    const den = Number(fractionMatch[2]);
    return Number.isFinite(Number(fractionMatch[1])) && Number.isFinite(den) && den !== 0;
  }
  const simpleMatch = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(trimmed);
  return simpleMatch && Number.isFinite(Number(trimmed));
}

const QUESTION_TEXT_MARKER = '_____';

function initialChoices(question?: QuestionDetailItem): ChoiceDraft[] {
  if (question?.choices.length) {
    return question.choices.map((choice) => ({
      id: choice.id,
      text: choice.choice_text,
      isCorrect: choice.is_correct,
    }));
  }
  return [
    { text: '', isCorrect: true },
    { text: '', isCorrect: false },
    { text: '', isCorrect: false },
    { text: '', isCorrect: false },
  ];
}

function splitLegacyAnswers(value: string): string[] {
  return value.split(/[;\n]/).map((answer) => answer.trim()).filter(Boolean);
}

function readMatchingPairs(config: QuestionConfig, legacyAnswer: string): MatchingPairDraft[] {
  const configured = Array.isArray(config.pairs)
    ? config.pairs as Partial<MatchingPairDraft>[]
    : [];
  if (configured.length) {
    return configured.map((pair, index) => ({
      id: pair.id || `pair-${index + 1}`,
      left_id: pair.left_id || `left-${index + 1}`,
      right_id: pair.right_id || `right-${index + 1}`,
      left: pair.left || '',
      right: pair.right || '',
    }));
  }
  const legacy = legacyAnswer.split(/[;\n]/).map((row) => {
    const [left = '', ...right] = row.split('=');
    return { left: left.trim(), right: right.join('=').trim() };
  }).filter((pair) => pair.left || pair.right);
  return legacy.map((pair, index) => ({
    id: `pair-${index + 1}`,
    left_id: `left-${index + 1}`,
    right_id: `right-${index + 1}`,
    ...pair,
  }));
}

function readOrderingItems(config: QuestionConfig, legacyAnswer: string): { items: string[]; ids: string[] } {
  const configuredItems = Array.isArray(config.items)
    ? (config.items as unknown[]).filter((item): item is string => typeof item === 'string')
    : [];
  const items = configuredItems.length ? configuredItems : splitLegacyAnswers(legacyAnswer);
  const configuredIds = Array.isArray(config.item_ids)
    ? (config.item_ids as unknown[]).filter((item): item is string => typeof item === 'string')
    : [];
  return {
    items,
    ids: items.map((_, index) => configuredIds[index] || `item-${index + 1}`),
  };
}

function readBlankGroups(config: QuestionConfig, legacyAnswer: string): string[][] {
  if (Array.isArray(config.blanks) && config.blanks.length) {
    return (config.blanks as unknown[]).map((group) =>
      Array.isArray(group)
        ? group.filter((answer): answer is string => typeof answer === 'string')
        : []
    );
  }
  return legacyAnswer.split('\n')
    .map((group) => group.split('|').map((answer) => answer.trim()).filter(Boolean))
    .filter((group) => group.length > 0);
}

function parseBlankDrafts(drafts: string[], count: number): string[][] {
  return Array.from({ length: count }, (_, index) =>
    (drafts[index] ?? '').split('|').map((answer) => answer.trim()).filter(Boolean)
  );
}

function moveItem<T>(items: T[], index: number, offset: number): T[] {
  const target = index + offset;
  if (target < 0 || target >= items.length) return items;
  const next = [...items];
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}

function questionTextForPreview(text: string): string {
  return text.replace(/_{5,}/g, '__________');
}

function countTextMarkers(text: string): number {
  return text.match(/_{5,}/g)?.length ?? 0;
}

function addMatchingPair(index: number): MatchingPairDraft {
  return {
    id: `pair-${Date.now()}-${index}`,
    left_id: `left-${Date.now()}-${index}`,
    right_id: `right-${Date.now()}-${index}`,
    left: '',
    right: '',
  };
}

function makeSnapshot(value: {
  questionType: string;
  questionText: string;
  marks: string;
  negativeMarks: string;
  difficulty: string;
  isRequired: boolean;
  explanation: string;
  choices: ChoiceDraft[];
  tfCorrect: string;
  config: QuestionConfig;
  matchingPairs: MatchingPairDraft[];
  orderingItems: string[];
  orderingIds: string[];
  acceptedAnswers: string[];
  acceptedAnswerDraft: string;
  blankGroups: string[][];
  blankDrafts: string[];
}): string {
  return JSON.stringify(value);
}

export const QuestionEditor: React.FC = () => {
  const { id, quizId: quizRouteId, questionId } = useParams<{ id?: string; quizId?: string; questionId?: string }>();
  const quizId = Number(id ?? quizRouteId);
  const parsedQuestionId = questionId ? Number(questionId) : null;
  const navigate = useNavigate();
  const location = useLocation();
  const questionTextRef = useRef<HTMLTextAreaElement>(null);

  const [quiz, setQuiz] = useState<QuizDetailData | null>(null);
  const [question, setQuestion] = useState<QuestionDetailItem | undefined>();
  const [questionType, setQuestionType] = useState('multiple_choice');
  const [questionText, setQuestionText] = useState('');
  const [marks, setMarks] = useState('1');
  const [negativeMarks, setNegativeMarks] = useState('0');
  const [difficulty, setDifficulty] = useState('medium');
  const [isRequired, setIsRequired] = useState(true);
  const [explanation, setExplanation] = useState('');
  const [choices, setChoices] = useState<ChoiceDraft[]>(initialChoices());
  const [tfCorrect, setTfCorrect] = useState('true');
  const [config, setConfig] = useState<QuestionConfig>({});
  const [matchingPairs, setMatchingPairs] = useState<MatchingPairDraft[]>([
    addMatchingPair(1), addMatchingPair(2),
  ]);
  const [orderingItems, setOrderingItems] = useState(['', '']);
  const [orderingIds, setOrderingIds] = useState(['item-1', 'item-2']);
  const [acceptedAnswers, setAcceptedAnswers] = useState<string[]>([]);
  const [acceptedAnswerDraft, setAcceptedAnswerDraft] = useState('');
  const [blankGroups, setBlankGroups] = useState<string[][]>([]);
  const [blankDrafts, setBlankDrafts] = useState<string[]>([]);
  const [questionCount, setQuestionCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [initialized, setInitialized] = useState(false);
  const [baseline, setBaseline] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [regrading, setRegrading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [statusMessage, setStatusMessage] = useState('');
  const [previewResponse, setPreviewResponse] = useState<StudentQuestionResponse>({
    selected_choice_id: null,
    selected_choice_ids: [],
    text_answer: '',
  });

  const snapshot = useMemo(() => makeSnapshot({
    questionType, questionText, marks, negativeMarks, difficulty, isRequired,
    explanation, choices, tfCorrect, config, matchingPairs, orderingItems,
    orderingIds, acceptedAnswers, acceptedAnswerDraft, blankGroups, blankDrafts,
  }), [
    questionType, questionText, marks, negativeMarks, difficulty, isRequired,
    explanation, choices, tfCorrect, config, matchingPairs, orderingItems,
    orderingIds, acceptedAnswers, acceptedAnswerDraft, blankGroups, blankDrafts,
  ]);
  const isDirty = initialized && baseline !== null && baseline !== snapshot;
  const blankCount = Math.max(countTextMarkers(questionText), blankDrafts.length, blankGroups.length);

  useEffect(() => {
    if (initialized && baseline === null) setBaseline(snapshot);
  }, [initialized, baseline, snapshot]);

  useEffect(() => {
    const textarea = questionTextRef.current;
    if (!textarea) return;
    textarea.style.height = 'auto';
    textarea.style.height = `${textarea.scrollHeight}px`;
  }, [questionText]);

  useEffect(() => {
    if (!statusMessage) return;
    const timeout = window.setTimeout(() => setStatusMessage(''), 4000);
    return () => window.clearTimeout(timeout);
  }, [statusMessage]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setInitialized(false);
    setBaseline(null);
    setError(null);
    fetchTeacherQuizDetail(quizId).then((data) => {
      if (!active) return;
      const currentQuestion = parsedQuestionId
        ? data.questions.find((item) => item.id === parsedQuestionId)
        : undefined;
      if (parsedQuestionId && !currentQuestion) {
        setError('Question not found in this quiz.');
      }
      const currentConfig = currentQuestion?.config ?? {};
      const legacyAnswer = currentQuestion?.correct_answer_text ?? '';
      const currentMatchingPairs = readMatchingPairs(currentConfig, legacyAnswer);
      const currentOrdering = readOrderingItems(currentConfig, legacyAnswer);
      const configuredAnswers = Array.isArray(currentConfig.accepted_answers)
        ? (currentConfig.accepted_answers as unknown[]).filter((answer): answer is string => typeof answer === 'string')
        : [];
      const currentAcceptedAnswers = configuredAnswers.length ? configuredAnswers : splitLegacyAnswers(legacyAnswer);
      const currentBlankGroups = readBlankGroups(currentConfig, legacyAnswer);
      const initialBlankDrafts = Array.from(
        { length: Math.max(countTextMarkers(currentQuestion?.question_text ?? ''), currentBlankGroups.length) },
        (_, index) => (currentBlankGroups[index] || []).join(' | ')
      );
      const trueFalseChoice = currentQuestion?.choices.find((choice) => choice.is_correct);

      setQuiz(data);
      setQuestion(currentQuestion);
      setQuestionType(currentQuestion?.question_type ?? 'multiple_choice');
      setQuestionText(currentQuestion?.question_text ?? '');
      setMarks(String(currentQuestion?.marks ?? 1));
      setNegativeMarks(String(currentQuestion?.negative_marks ?? 0));
      setDifficulty(currentQuestion?.difficulty ?? 'medium');
      setIsRequired(currentQuestion?.is_required ?? true);
      setExplanation(currentQuestion?.explanation ?? '');
      setChoices(initialChoices(currentQuestion));
      if (currentQuestion?.question_type === 'numeric') {
        const rawNumeric = currentConfig.raw_value ?? currentConfig.value ?? legacyAnswer;
        setConfig({
          ...currentConfig,
          raw_value: rawNumeric !== undefined && rawNumeric !== null ? String(rawNumeric) : '',
          value: rawNumeric !== undefined && rawNumeric !== null ? String(rawNumeric) : '',
        });
        setAcceptedAnswerDraft(rawNumeric !== undefined && rawNumeric !== null ? String(rawNumeric) : '');
      } else if (currentQuestion?.question_type === 'math_expression') {
        setConfig({
          ...currentConfig,
          accepted_answers: currentAcceptedAnswers,
          matching_mode: String(currentConfig.matching_mode || 'equivalent'),
        });
        setAcceptedAnswerDraft('');
      } else {
        setConfig(currentConfig);
        setAcceptedAnswerDraft('');
      }
      setMatchingPairs(currentMatchingPairs.length ? currentMatchingPairs : [addMatchingPair(1), addMatchingPair(2)]);
      setOrderingItems(currentOrdering.items.length ? currentOrdering.items : ['', '']);
      setOrderingIds(currentOrdering.items.length ? currentOrdering.ids : ['item-1', 'item-2']);
      setAcceptedAnswers(currentAcceptedAnswers);
      setBlankGroups(currentBlankGroups);
      setBlankDrafts(initialBlankDrafts);
      setTfCorrect(trueFalseChoice?.choice_text.toLowerCase() === 'false' ? 'false' : 'true');
      setQuestionCount(data.questions.length);
      setFieldErrors({});
      setPreviewResponse({ selected_choice_id: null, selected_choice_ids: [], text_answer: '' });
      setInitialized(true);
    }).catch((err: unknown) => {
      if (active) setError(err instanceof Error ? err.message : 'Unable to load quiz question.');
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [quizId, parsedQuestionId]);

  useEffect(() => {
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!isDirty || saving) return;
      event.preventDefault();
      event.returnValue = '';
    };
    const handleInternalNavigation = (event: MouseEvent) => {
      if (!isDirty || saving || event.defaultPrevented || event.button !== 0
        || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const target = event.target;
      if (!(target instanceof Element)) return;
      const anchor = target.closest('a[href]');
      if (!(anchor instanceof HTMLAnchorElement) || anchor.target || anchor.hasAttribute('download')) return;
      const destination = new URL(anchor.href, window.location.href);
      if (destination.origin !== window.location.origin) return;
      const nextPath = `${destination.pathname}${destination.search}${destination.hash}`;
      const currentPath = `${location.pathname}${location.search}${location.hash}`;
      if (nextPath === currentPath) return;
      event.preventDefault();
      event.stopPropagation();
      if (window.confirm('You have unsaved changes. Leave without saving?')) navigate(nextPath);
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    if (isDirty) document.addEventListener('click', handleInternalNavigation, true);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
      document.removeEventListener('click', handleInternalNavigation, true);
    };
  }, [isDirty, saving, location.hash, location.pathname, location.search, navigate]);

  function updateFieldError(name: string) {
    setFieldErrors((current) => {
      if (!current[name]) return current;
      const next = { ...current };
      delete next[name];
      return next;
    });
  }

  function changeChoice(index: number, patch: Partial<ChoiceDraft>) {
    setChoices((current) => current.map((choice, choiceIndex) =>
      choiceIndex === index ? { ...choice, ...patch } : choice
    ));
    updateFieldError('choices');
  }

  function changeQuestionType(type: string) {
    setQuestionType(type);
    setChoices(initialChoices());
    if (type === 'numeric') {
      setConfig({
        tolerance: '0',
        tolerance_type: 'absolute',
        unit: '',
        significant_figures: '',
        matching_mode: 'equivalent',
      });
    } else if (type === 'math_expression') {
      setConfig({
        accepted_answers: [],
        matching_mode: 'equivalent',
      });
    } else {
      setConfig({});
    }
    setMatchingPairs([addMatchingPair(1), addMatchingPair(2)]);
    setOrderingItems(['', '']);
    setOrderingIds(['item-1', 'item-2']);
    setAcceptedAnswers([]);
    setAcceptedAnswerDraft('');
    setBlankGroups([]);
    setBlankDrafts([]);
    setPreviewResponse({ selected_choice_id: null, selected_choice_ids: [], text_answer: '' });
    setFieldErrors({});
  }

  function insertBlank() {
    const textarea = questionTextRef.current;
    const start = textarea?.selectionStart ?? questionText.length;
    const end = textarea?.selectionEnd ?? start;
    const nextText = `${questionText.slice(0, start)}${QUESTION_TEXT_MARKER}${questionText.slice(end)}`;
    setQuestionText(nextText);
    setBlankGroups((current) => [...current, []]);
    setBlankDrafts((current) => [...current, '']);
    updateFieldError('blanks');
    requestAnimationFrame(() => {
      if (!textarea) return;
      const cursor = start + QUESTION_TEXT_MARKER.length;
      textarea.focus();
      textarea.setSelectionRange(cursor, cursor);
    });
  }

  function insertTable() {
    const textarea = questionTextRef.current;
    const start = textarea?.selectionStart ?? questionText.length;
    const end = textarea?.selectionEnd ?? start;
    const insertion = insertMarkdownTable(questionText, start, end);
    setQuestionText(insertion.text);
    requestAnimationFrame(() => {
      if (!textarea) return;
      textarea.focus();
      textarea.setSelectionRange(insertion.cursor, insertion.cursor);
    });
  }

  function addAcceptedAnswer() {
    const value = acceptedAnswerDraft.trim();
    if (!value) return;
    if (!acceptedAnswers.includes(value)) setAcceptedAnswers((current) => [...current, value]);
    setAcceptedAnswerDraft('');
    updateFieldError('accepted_answers');
  }

  function previewQuestion(): StudentTakeQuestion {
    const maxChoiceId = choices.reduce((max, choice) => Math.max(max, choice.id ?? 0), 0);
    const studentChoices = questionType === 'true_false'
      ? [
          { id: 1, choice_text: 'True' },
          { id: 2, choice_text: 'False' },
        ]
      : choices.map((choice, index) => ({
          id: choice.id ?? maxChoiceId + index + 1,
          choice_text: choice.text || `Choice ${index + 1}`,
        }));
    let studentConfig: Record<string, unknown> = {};
    if (questionType === 'multiple_choice') {
      studentConfig = { allow_multiple: choices.filter((choice) => choice.isCorrect && choice.text.trim()).length > 1 };
    } else if (questionType === 'matching') {
      studentConfig = {
        pairs: matchingPairs.filter((pair) => pair.left.trim() && pair.right.trim()).map((pair) => ({
          id: `left:${pair.left_id}`,
          text: pair.left,
        })),
        right_options: matchingPairs.filter((pair) => pair.left.trim() && pair.right.trim()).map((pair) => ({
          id: `right:${pair.right_id}`,
          text: pair.right,
        })),
      };
    } else if (questionType === 'ordering') {
      studentConfig = {
        items: orderingItems.map((text, index) => ({
          id: `item:${orderingIds[index]}`,
          text: text || `Item ${index + 1}`,
        })),
      };
    } else if (questionType === 'fill_blank') {
      studentConfig = { answer_format: 'blanks', blank_count: blankCount };
    } else if (questionType === 'essay') {
      studentConfig = { rubric: String(config.rubric || '') };
    } else if (questionType === 'numeric') {
      const sigFigsRaw = String(config.significant_figures ?? '').trim();
      studentConfig = {
        answer_format: 'numeric',
        requires_unit: Boolean(String(config.unit || '').trim()),
        ...(sigFigsRaw && Number.isInteger(Number(sigFigsRaw)) ? { significant_figures: Number(sigFigsRaw) } : {}),
      };
    } else if (questionType === 'math_expression') {
      studentConfig = { answer_format: 'math_expression' };
    }
    return {
      id: parsedQuestionId ?? 0,
      order: question?.order ?? questionCount + 1,
      question_type: questionType,
      question_text: questionTextForPreview(questionText) || 'Your question will appear here.',
      marks: Number(marks) || 0,
      choices: studentChoices,
      config: studentConfig,
    };
  }

  const liveQuestion = previewQuestion();

  function updatePreviewResponse(next: Partial<StudentQuestionResponse>) {
    setPreviewResponse((current) => ({
      ...current,
      ...next,
      answer_data: next.answer_data
        ? { ...current.answer_data, ...next.answer_data }
        : current.answer_data,
    }));
  }

  function validate(): Record<string, string> {
    const next: Record<string, string> = {};
    if (!questionText.trim()) next.question_text = 'Enter the question text.';
    const marksNumber = Number(marks);
    if (!marks.trim() || !Number.isFinite(marksNumber) || !Number.isInteger(marksNumber) || marksNumber < 1) {
      next.marks = 'Marks must be a whole number of at least 1.';
    }
    if (!Number.isFinite(Number(negativeMarks)) || Number(negativeMarks) < 0) next.negative_marks = 'Negative marks cannot be less than zero.';
    if (questionType === 'multiple_choice') {
      const completed = choices.filter((choice) => choice.text.trim());
      if (completed.length < 2) next.choices = 'Add at least two non-empty choices.';
      else if (!completed.some((choice) => choice.isCorrect)) next.choices = 'Mark at least one choice as correct.';
    } else if (questionType === 'matching') {
      const incomplete = matchingPairs.some((pair) => Boolean(pair.left.trim()) !== Boolean(pair.right.trim()));
      const completed = matchingPairs.filter((pair) => pair.left.trim() && pair.right.trim());
      if (incomplete) next.matching = 'Complete both sides of each pair or remove the empty row.';
      else if (completed.length < 2) next.matching = 'Add at least two complete matching pairs.';
    } else if (questionType === 'ordering') {
      const completed = orderingItems.map((item) => item.trim()).filter(Boolean);
      if (completed.length < 2 || new Set(completed.map((item) => item.toLocaleLowerCase())).size !== completed.length) {
        next.ordering = 'Add at least two distinct items in the correct order.';
      }
    } else if (questionType === 'short_answer') {
      const answers = [...acceptedAnswers, acceptedAnswerDraft.trim()].filter(Boolean);
      if (!answers.length) next.accepted_answers = 'Add at least one accepted answer.';
    } else if (questionType === 'fill_blank') {
      const parsedGroups = parseBlankDrafts(blankDrafts, blankCount);
      setBlankGroups(parsedGroups);
      if (!blankCount) next.blanks = 'Insert a blank in the question text.';
      else if (parsedGroups.slice(0, blankCount).some((group) => !group.some((answer) => answer.trim()))) {
        next.blanks = 'Enter at least one accepted answer for each blank.';
      }
    } else if (questionType === 'numeric') {
      const numericRaw = String(config.raw_value ?? acceptedAnswerDraft ?? '').trim();
      if (!isValidNumericInput(numericRaw)) {
        next.numeric_value = 'Enter a valid numeric answer (e.g. 0.5 or 1/2).';
      }
      const tolRaw = String(config.tolerance ?? '').trim();
      if (tolRaw && (!Number.isFinite(Number(tolRaw)) || Number(tolRaw) < 0)) {
        next.numeric_tolerance = 'Tolerance must be 0 or greater.';
      }
      const sigFigsRaw = String(config.significant_figures ?? '').trim();
      if (sigFigsRaw) {
        const sigFigsNum = Number(sigFigsRaw);
        if (!Number.isInteger(sigFigsNum) || sigFigsNum < 1 || sigFigsNum > 15) {
          next.numeric_sig_figs = 'Significant figures must be a whole number between 1 and 15.';
        }
      }
    } else if (questionType === 'math_expression') {
      const existing = Array.isArray(config.accepted_answers)
        ? (config.accepted_answers as unknown[]).filter((item): item is string => typeof item === 'string' && Boolean(item.trim()))
        : [];
      const all = [...existing, acceptedAnswerDraft.trim()].filter(Boolean);
      if (!all.length) {
        next.math_expressions = 'Enter at least one accepted math expression.';
      }
    }
    return next;
  }

  function focusFirstError(next: Record<string, string>) {
    const order = [
      'question_text',
      'marks',
      'negative_marks',
      'choices',
      'matching',
      'ordering',
      'accepted_answers',
      'blanks',
      'numeric_value',
      'numeric_tolerance',
      'numeric_sig_figs',
      'math_expressions',
    ];
    const field = order.find((name) => next[name]);
    if (!field) return;
    requestAnimationFrame(() => {
      const target = document.querySelector<HTMLElement>(`[data-error-field="${field}"]`);
      target?.focus();
    });
  }

  function buildAnswerKeyPayload(blankAnswers: string[][]): Record<string, unknown> {
    if (questionType === 'multiple_choice') {
      const completedChoices = choices.filter((choice) => choice.text.trim());
      return {
        choices: completedChoices.map((choice) => ({
          id: choice.id,
          text: choice.text.trim(),
          is_correct: choice.isCorrect,
        })),
        config: { allow_multiple: completedChoices.filter((choice) => choice.isCorrect).length > 1 },
      };
    }
    if (questionType === 'true_false') return { tf_correct: tfCorrect, config: {} };
    if (questionType === 'matching') {
      const pairs = matchingPairs.filter((pair) => pair.left.trim() && pair.right.trim()).map((pair) => ({
        id: pair.id,
        left_id: pair.left_id,
        right_id: pair.right_id,
        left: pair.left.trim(),
        right: pair.right.trim(),
      }));
      return {
        correct_answer: pairs.map((pair) => `${pair.left}=${pair.right}`).join('; '),
        config: { pairs },
      };
    }
    if (questionType === 'ordering') {
      const rows = orderingItems.map((item, index) => ({ item: item.trim(), id: orderingIds[index] }))
        .filter((row) => row.item);
      return {
        correct_answer: rows.map((row) => row.item).join('; '),
        config: { items: rows.map((row) => row.item), item_ids: rows.map((row) => row.id) },
      };
    }
    if (questionType === 'short_answer') {
      const answers = [...acceptedAnswers, acceptedAnswerDraft.trim()].filter(Boolean);
      return {
        correct_answer: answers.join('; '),
        config: { ...config, accepted_answers: answers },
      };
    }
    if (questionType === 'fill_blank') {
      return { config: { ...config, accepted_answers: [], blanks: blankAnswers } };
    }
    if (questionType === 'numeric') {
      const rawValue = String(config.raw_value ?? acceptedAnswerDraft ?? '').trim();
      const unit = String(config.unit || '').trim();
      const tolRaw = String(config.tolerance ?? '0').trim();
      const sigFigsRaw = String(config.significant_figures ?? '').trim();
      return {
        correct_answer: unit ? `${rawValue} ${unit}` : rawValue,
        config: {
          raw_value: rawValue,
          value: rawValue,
          tolerance: tolRaw ? Number(tolRaw) : 0,
          tolerance_type: String(config.tolerance_type || 'absolute'),
          unit,
          significant_figures: sigFigsRaw ? Number(sigFigsRaw) : null,
          matching_mode: String(config.matching_mode || 'equivalent'),
        },
      };
    }
    if (questionType === 'math_expression') {
      const existing = Array.isArray(config.accepted_answers)
        ? (config.accepted_answers as unknown[]).filter((item): item is string => typeof item === 'string' && Boolean(item.trim()))
        : [];
      const draft = acceptedAnswerDraft.trim();
      const allExpressions = draft && !existing.includes(draft) ? [...existing, draft] : existing;
      return {
        correct_answer: allExpressions.join('; '),
        config: {
          accepted_answers: allExpressions,
          matching_mode: String(config.matching_mode || 'equivalent'),
        },
      };
    }
    return { config: { ...config, rubric: String(config.rubric || '') } };
  }

  async function handleSave(mode: 'save' | 'add'): Promise<void> {
    if (!quiz || saving) return;
    const parsedBlankGroups = parseBlankDrafts(blankDrafts, blankCount);
    setBlankGroups(parsedBlankGroups);
    const nextErrors = validate();
    setFieldErrors(nextErrors);
    if (Object.keys(nextErrors).length) {
      focusFirstError(nextErrors);
      return;
    }

    const answerPayload = buildAnswerKeyPayload(parsedBlankGroups);
    const payload: Record<string, unknown> = {
      question_type: questionType,
      question_text: questionText.trim(),
      marks: Number(marks),
      difficulty,
      negative_marks: Number(negativeMarks),
      explanation: explanation.trim(),
      is_required: isRequired,
      tf_correct: tfCorrect,
      ...answerPayload,
    };

    setSaving(true);
    setError(null);
    setStatusMessage('');
    try {
      const result = await saveQuestion(quizId, mode === 'add' ? null : parsedQuestionId, payload);
      if (mode === 'add') {
        const nextCount = questionCount + 1;
        setQuestionCount(nextCount);
        setQuestion(undefined);
        setQuestionText('');
        setExplanation('');
        setChoices(initialChoices());
        setTfCorrect('true');
        setConfig(
          questionType === 'numeric'
            ? { tolerance: '0', tolerance_type: 'absolute', unit: '', significant_figures: '', matching_mode: 'equivalent' }
            : questionType === 'math_expression'
              ? { accepted_answers: [], matching_mode: 'equivalent' }
              : {}
        );
        setMatchingPairs([addMatchingPair(1), addMatchingPair(2)]);
        setOrderingItems(['', '']);
        setOrderingIds(['item-1', 'item-2']);
        setAcceptedAnswers([]);
        setAcceptedAnswerDraft('');
        setBlankGroups([]);
        setBlankDrafts([]);
        setFieldErrors({});
        setPreviewResponse({ selected_choice_id: null, selected_choice_ids: [], text_answer: '' });
        setBaseline(null);
        setStatusMessage(`Question saved. This quiz now has ${nextCount} ${nextCount === 1 ? 'question' : 'questions'}.`);
        questionTextRef.current?.focus();
      } else {
        setBaseline(makeSnapshot({
          questionType, questionText, marks, negativeMarks, difficulty, isRequired,
          explanation, choices, tfCorrect, config, matchingPairs, orderingItems,
          orderingIds, acceptedAnswers, acceptedAnswerDraft,
          blankGroups: parsedBlankGroups,
          blankDrafts,
        }));
        navigate(`/teacher/questions/${quizId}?highlight=${result.question_id}`);
      }
    } catch (err) {
      if (err instanceof ApiError && err.fields) {
        const answerField = questionType === 'matching' ? 'matching'
          : questionType === 'ordering' ? 'ordering'
            : questionType === 'short_answer' ? 'accepted_answers'
              : questionType === 'fill_blank' ? 'blanks'
                : questionType === 'numeric' ? 'numeric_value'
                  : questionType === 'math_expression' ? 'math_expressions'
                    : questionType === 'multiple_choice' || questionType === 'true_false' ? 'choices'
                      : null;
        const fieldMap: Record<string, string | null> = {
          question_text: 'question_text',
          marks: 'marks',
          negative_marks: 'negative_marks',
          choices: 'choices',
          correct_answer: answerField,
          config: answerField,
        };
        const mapped: Record<string, string> = {};
        const unmapped: string[] = [];
        for (const [name, messages] of Object.entries(err.fields)) {
          const field = fieldMap[name];
          const message = messages[0] || err.message;
          if (field) mapped[field] = message;
          else unmapped.push(message);
        }
        if (Object.keys(mapped).length) {
          setFieldErrors((current) => ({ ...current, ...mapped }));
          focusFirstError(mapped);
        }
        setError(unmapped.length ? unmapped.join(' ') : Object.keys(mapped).length ? null : err.message);
      } else {
        setError(err instanceof Error ? err.message : 'Unable to save question.');
      }
    } finally {
      setSaving(false);
    }
  }

  function questionKeyPayload(blankAnswers: string[][]): Record<string, unknown> {
    const payload = buildAnswerKeyPayload(blankAnswers);
    if (questionType === 'true_false') return { tf_correct: tfCorrect };
    return payload;
  }

  function markQuestionKeySaved(blankAnswers: string[][]) {
    if (!baseline) return;
    const saved = JSON.parse(baseline) as Record<string, unknown>;
    if (questionType === 'multiple_choice') saved.choices = choices;
    if (questionType === 'true_false') saved.tfCorrect = tfCorrect;
    if (questionType === 'matching') saved.matchingPairs = matchingPairs;
    if (questionType === 'ordering') {
      saved.orderingItems = orderingItems;
      saved.orderingIds = orderingIds;
    }
    if (questionType === 'short_answer') {
      const answers = [...acceptedAnswers, acceptedAnswerDraft.trim()].filter(Boolean);
      saved.acceptedAnswers = answers;
      saved.acceptedAnswerDraft = '';
      setAcceptedAnswers(answers);
      setAcceptedAnswerDraft('');
    }
    if (questionType === 'fill_blank') {
      saved.blankGroups = blankAnswers;
      saved.blankDrafts = blankDrafts;
      setBlankGroups(blankAnswers);
    }
    if (questionType === 'numeric') {
      saved.config = config;
      saved.acceptedAnswerDraft = acceptedAnswerDraft;
    }
    if (questionType === 'math_expression') {
      const existing = Array.isArray(config.accepted_answers)
        ? (config.accepted_answers as unknown[]).filter((item): item is string => typeof item === 'string' && Boolean(item.trim()))
        : [];
      const draft = acceptedAnswerDraft.trim();
      const allExpressions = draft && !existing.includes(draft) ? [...existing, draft] : existing;
      const nextConfig = { ...config, accepted_answers: allExpressions };
      saved.config = nextConfig;
      saved.acceptedAnswerDraft = '';
      setConfig(nextConfig);
      setAcceptedAnswerDraft('');
    }
    setBaseline(JSON.stringify(saved));
  }

  async function handleRegrade() {
    if (!quiz || !parsedQuestionId || saving || regrading) return;
    const blankAnswers = parseBlankDrafts(blankDrafts, blankCount);
    const nextErrors = validate();
    setFieldErrors(nextErrors);
    if (Object.keys(nextErrors).length) {
      focusFirstError(nextErrors);
      return;
    }
    if (!window.confirm(
      'Regrade this question in every submitted and in-progress attempt? Auto-graded scores and attempt totals will be recalculated. Manually graded or overridden responses will keep their scores.'
    )) return;

    setRegrading(true);
    setError(null);
    setStatusMessage('');
    try {
      const result = await regradeQuizQuestion(
        quizId,
        parsedQuestionId,
        questionKeyPayload(blankAnswers)
      );
      markQuestionKeySaved(blankAnswers);
      setStatusMessage(result.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to regrade this question.');
    } finally {
      setRegrading(false);
    }
  }

  if (loading) return <LoadingSpinner size="lg" message="Loading question editor..." />;
  if (!quiz) return <Alert variant="danger">{error || 'Quiz is unavailable.'}</Alert>;

  const typeLabel = QUESTION_TYPES.find((item) => item.value === questionType)?.label ?? questionType;
  const preview = (
    <div className="question-editor-preview__card">
      <div className="question-editor-preview__meta">
        <span className="stu-badge stu-badge--sky">Question preview</span>
        <span className="stu-badge stu-badge--muted">{liveQuestion.marks} {liveQuestion.marks === 1 ? 'mark' : 'marks'}</span>
      </div>
      <div className="stu-exam-question-text"><QuestionContent text={liveQuestion.question_text} /></div>
      {(() => {
        const Player = getQuestionType(questionType).Player;
        return <Player question={liveQuestion} response={previewResponse} onChange={updatePreviewResponse} />;
      })()}
      {explanation.trim() && (
        <div className="core-space--margin-top-3 core-space--padding-2 core-radius core-type--small stu-panel-alt" data-testid="preview-explanation">
          <strong>Explanation: </strong>
          <MathText text={explanation.trim()} />
        </div>
      )}
    </div>
  );

  return (
    <div className="assessment-page core-container core-space--padding-y-4 question-editor">
      <div className="core-space--margin-bottom-3">
        <Link to={`/teacher/questions/${quizId}`} className="core-text--decoration-none">&larr; Back to {quiz.title}</Link>
      </div>
      <h1 className="core-type--heading-3 core-space--margin-bottom-2">{parsedQuestionId ? 'Edit Question' : 'Add Question'}</h1>
      <p className="core-text--muted core-space--margin-bottom-4">{parsedQuestionId ? 'Update the question and check how it appears to students.' : 'Build a question and preview the student experience as you go.'}</p>
      {quiz.status === 'published' && (quiz.total_attempts ?? 0) > 0 && (
        <div data-testid="live-quiz-edit-warning">
          <Alert variant="warning" className="core-space--margin-bottom-3">
            {quiz.total_attempts} students have attempted this quiz. Changes affect new attempts only.
          </Alert>
        </div>
      )}
      {error && <Alert variant="danger" dismissible onDismiss={() => setError(null)}>{error}</Alert>}
      {statusMessage && <div className="question-editor-toast" role="status" aria-live="polite">{statusMessage}</div>}

      <div className="question-editor-layout">
        <form className="question-editor-form" noValidate onSubmit={(event) => {
          event.preventDefault();
          void handleSave('save');
        }}>
          {!parsedQuestionId ? (
            <section className="core-card question-editor-section">
              <div className="core-card__body">
                <h2 className="question-editor-section__title">1. Type</h2>
                <p className="question-editor-section__hint">Choose how students will answer.</p>
                <div className="question-editor-type-grid">
                  {QUESTION_TYPES.map(({ value, label, description, icon: Icon }) => (
                    <button
                      type="button"
                      key={value}
                      className={`question-editor-type-card${questionType === value ? ' is-selected' : ''}`}
                      aria-pressed={questionType === value}
                      onClick={() => changeQuestionType(value)}
                    >
                      <Icon aria-hidden="true" size={20} />
                      <span className="question-editor-type-card__label">{label}</span>
                      <span className="question-editor-type-card__description">{description}</span>
                    </button>
                  ))}
                </div>
              </div>
            </section>
          ) : (
            <div className="question-editor-readonly-type">
              <span className="core-text--muted">Question type</span>
              <span className="core-badge core-surface--light core-text--dark core-border">{typeLabel}</span>
            </div>
          )}

          <section className="core-card question-editor-section">
            <div className="core-card__body">
              <h2 className="question-editor-section__title">{parsedQuestionId ? '1.' : '2.'} Question text</h2>
              <div className="question-editor-field">
                <label className="core-field__label" htmlFor="question-text">Question *</label>
                <textarea
                  ref={questionTextRef}
                  id="question-text"
                  className="core-field__input question-editor-autosize"
                  name="question_text"
                  rows={2}
                  value={questionText}
                  aria-invalid={Boolean(fieldErrors.question_text)}
                  aria-describedby={fieldErrors.question_text ? 'question-text-error' : undefined}
                  data-error-field="question_text"
                  onChange={(event) => {
                    setQuestionText(event.target.value);
                    event.currentTarget.style.height = 'auto';
                    event.currentTarget.style.height = `${event.currentTarget.scrollHeight}px`;
                    updateFieldError('question_text');
                  }}
                  placeholder="Write the question students will see"
                />
                <p className="question-editor-section__hint">
                  Add a Markdown table with the button below, or type one using | separators.
                </p>
                <Button type="button" variant="outline-secondary" size="sm" onClick={insertTable}>Insert table</Button>
                {fieldErrors.question_text && <span className="question-editor-error" id="question-text-error" role="alert">{fieldErrors.question_text}</span>}
                {questionType === 'fill_blank' && (
                  <Button type="button" variant="outline-secondary" size="sm" onClick={insertBlank}>Insert blank (____)</Button>
                )}
              </div>
            </div>
          </section>

          <section className="core-card question-editor-section">
            <div className="core-card__body">
              <h2 className="question-editor-section__title">{parsedQuestionId ? '2.' : '3.'} Answer</h2>
              {questionType === 'multiple_choice' && (
                <fieldset className="question-editor-fieldset" data-error-field="choices" tabIndex={-1}>
                  <legend className="core-field__label">Answer choices</legend>
                  <p className="question-editor-section__hint">One correct choice means students select a single answer. Mark more than one correct choice to let students select several.</p>
                  {choices.map((choice, index) => (
                    <div className="question-editor-choice-row" key={choice.id ?? index}>
                      <label className="core-visually-hidden" htmlFor={`choice-${index}`}>Choice {index + 1}</label>
                      <input
                        id={`choice-${index}`}
                        className="core-field__input"
                        value={choice.text}
                        aria-invalid={Boolean(fieldErrors.choices)}
                        onChange={(event) => changeChoice(index, { text: event.target.value })}
                        placeholder={`Choice ${index + 1}`}
                      />
                      <label className="core-field__check core-space--margin-bottom-0">
                        <input className="core-field__check-input" type="checkbox" checked={choice.isCorrect} aria-invalid={Boolean(fieldErrors.choices)} onChange={(event) => changeChoice(index, { isCorrect: event.target.checked })} />
                        <span className="core-field__check-label">Correct</span>
                      </label>
                      <Button type="button" variant="outline-secondary" size="sm" aria-label={`Move choice ${index + 1} up`} disabled={index === 0} onClick={() => setChoices((current) => moveItem(current, index, -1))}><ArrowUp size={16} aria-hidden="true" /></Button>
                      <Button type="button" variant="outline-secondary" size="sm" aria-label={`Move choice ${index + 1} down`} disabled={index === choices.length - 1} onClick={() => setChoices((current) => moveItem(current, index, 1))}><ArrowDown size={16} aria-hidden="true" /></Button>
                      <Button type="button" variant="outline-danger" size="sm" aria-label={`Remove choice ${index + 1}`} disabled={choices.length <= 2} onClick={() => setChoices((current) => current.filter((_, choiceIndex) => choiceIndex !== index))}><X size={16} aria-hidden="true" /></Button>
                    </div>
                  ))}
                  {fieldErrors.choices && <span className="question-editor-error" role="alert">{fieldErrors.choices}</span>}
                  <Button type="button" variant="outline-secondary" size="sm" onClick={() => setChoices((current) => [...current, { text: '', isCorrect: false }])}>Add choice</Button>
                </fieldset>
              )}

              {questionType === 'true_false' && (
                <fieldset className="question-editor-fieldset">
                  <legend className="core-field__label">Correct answer</legend>
                  <div className="question-editor-radio-row">
                    {['true', 'false'].map((value) => (
                      <label className="core-field__check" key={value}>
                        <input className="core-field__check-input" type="radio" name="correct-true-false" value={value} checked={tfCorrect === value} onChange={() => setTfCorrect(value)} />
                        <span className="core-field__check-label core-text--capitalize">{value}</span>
                      </label>
                    ))}
                  </div>
                </fieldset>
              )}

              {questionType === 'matching' && (
                <fieldset className="question-editor-fieldset" data-error-field="matching" tabIndex={-1}>
                  <legend className="core-field__label">Matching pairs</legend>
                  {matchingPairs.map((pair, index) => (
                    <div className="question-editor-matching-row" key={pair.id}>
                      <label className="core-visually-hidden" htmlFor={`matching-left-${index}`}>Pair {index + 1}, left side</label>
                      <input id={`matching-left-${index}`} className="core-field__input" value={pair.left} aria-invalid={Boolean(fieldErrors.matching)} placeholder="Left item" onChange={(event) => {
                        setMatchingPairs((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, left: event.target.value } : item));
                        updateFieldError('matching');
                      }} />
                      <span aria-hidden="true">↔</span>
                      <label className="core-visually-hidden" htmlFor={`matching-right-${index}`}>Pair {index + 1}, right side</label>
                      <input id={`matching-right-${index}`} className="core-field__input" value={pair.right} aria-invalid={Boolean(fieldErrors.matching)} placeholder="Right item" onChange={(event) => {
                        setMatchingPairs((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, right: event.target.value } : item));
                        updateFieldError('matching');
                      }} />
                      <Button type="button" variant="outline-secondary" size="sm" aria-label={`Move pair ${index + 1} up`} disabled={index === 0} onClick={() => setMatchingPairs((current) => moveItem(current, index, -1))}><ArrowUp size={16} aria-hidden="true" /></Button>
                      <Button type="button" variant="outline-secondary" size="sm" aria-label={`Move pair ${index + 1} down`} disabled={index === matchingPairs.length - 1} onClick={() => setMatchingPairs((current) => moveItem(current, index, 1))}><ArrowDown size={16} aria-hidden="true" /></Button>
                      <Button type="button" variant="outline-danger" size="sm" aria-label={`Remove pair ${index + 1}`} disabled={matchingPairs.length <= 2} onClick={() => setMatchingPairs((current) => current.filter((_, itemIndex) => itemIndex !== index))}><X size={16} aria-hidden="true" /></Button>
                    </div>
                  ))}
                  {fieldErrors.matching && <span className="question-editor-error" role="alert">{fieldErrors.matching}</span>}
                  <Button type="button" variant="outline-secondary" size="sm" onClick={() => setMatchingPairs((current) => [...current, addMatchingPair(current.length + 1)])}>Add pair</Button>
                </fieldset>
              )}

              {questionType === 'ordering' && (
                <fieldset className="question-editor-fieldset" data-error-field="ordering" tabIndex={-1}>
                  <legend className="core-field__label">Correct order</legend>
                  {orderingItems.map((item, index) => (
                    <div className="question-editor-order-row" key={orderingIds[index]}>
                      <span className="question-editor-order-row__number">{index + 1}</span>
                      <label className="core-visually-hidden" htmlFor={`ordering-item-${index}`}>Correct order, item {index + 1}</label>
                      <input id={`ordering-item-${index}`} className="core-field__input" value={item} aria-invalid={Boolean(fieldErrors.ordering)} placeholder={`Item ${index + 1}`} onChange={(event) => {
                        setOrderingItems((current) => current.map((value, itemIndex) => itemIndex === index ? event.target.value : value));
                        updateFieldError('ordering');
                      }} />
                      <Button type="button" variant="outline-secondary" size="sm" aria-label={`Move item ${index + 1} up`} disabled={index === 0} onClick={() => {
                        setOrderingItems((current) => moveItem(current, index, -1));
                        setOrderingIds((current) => moveItem(current, index, -1));
                      }}><ArrowUp size={16} aria-hidden="true" /></Button>
                      <Button type="button" variant="outline-secondary" size="sm" aria-label={`Move item ${index + 1} down`} disabled={index === orderingItems.length - 1} onClick={() => {
                        setOrderingItems((current) => moveItem(current, index, 1));
                        setOrderingIds((current) => moveItem(current, index, 1));
                      }}><ArrowDown size={16} aria-hidden="true" /></Button>
                      <Button type="button" variant="outline-danger" size="sm" aria-label={`Remove item ${index + 1}`} disabled={orderingItems.length <= 2} onClick={() => {
                        setOrderingItems((current) => current.filter((_, itemIndex) => itemIndex !== index));
                        setOrderingIds((current) => current.filter((_, itemIndex) => itemIndex !== index));
                      }}><X size={16} aria-hidden="true" /></Button>
                    </div>
                  ))}
                  {fieldErrors.ordering && <span className="question-editor-error" role="alert">{fieldErrors.ordering}</span>}
                  <Button type="button" variant="outline-secondary" size="sm" onClick={() => {
                    setOrderingItems((current) => [...current, '']);
                    setOrderingIds((current) => [...current, `item-${Date.now()}`]);
                  }}>Add item</Button>
                </fieldset>
              )}

              {questionType === 'short_answer' && (
                <div className="question-editor-field" data-error-field="accepted_answers">
                  <label className="core-field__label" htmlFor="accepted-answer-input">Accepted answers</label>
                  <p className="question-editor-section__hint">Press Enter to add each accepted answer. Existing case-sensitivity rules are preserved.</p>
                  <div className="question-editor-chip-list">
                    {acceptedAnswers.map((answer, index) => (
                      <span className="question-editor-chip" key={`${answer}-${index}`}>
                        {answer}
                        <button type="button" aria-label={`Remove accepted answer ${answer}`} onClick={() => setAcceptedAnswers((current) => current.filter((_, answerIndex) => answerIndex !== index))}><X size={14} aria-hidden="true" /></button>
                      </span>
                    ))}
                  </div>
                  <input id="accepted-answer-input" className="core-field__input" value={acceptedAnswerDraft} aria-invalid={Boolean(fieldErrors.accepted_answers)} onChange={(event) => setAcceptedAnswerDraft(event.target.value)} onKeyDown={(event) => {
                    if (event.key === 'Enter') {
                      event.preventDefault();
                      addAcceptedAnswer();
                    }
                  }} placeholder="Type an answer and press Enter" />
                  {fieldErrors.accepted_answers && <span className="question-editor-error" role="alert">{fieldErrors.accepted_answers}</span>}
                </div>
              )}

              {questionType === 'fill_blank' && (
                <fieldset className="question-editor-fieldset" data-error-field="blanks" tabIndex={-1}>
                  <legend className="core-field__label">Accepted answers for each blank</legend>
                  <p className="question-editor-section__hint">Separate accepted alternatives with a vertical bar ( | ).</p>
                  {Array.from({ length: blankCount }, (_, index) => (
                    <div className="question-editor-field" key={index}>
                      <label className="core-field__label" htmlFor={`blank-answer-${index}`}>Blank {index + 1}</label>
                      <input
                        id={`blank-answer-${index}`}
                        className="core-field__input"
                        value={blankDrafts[index] ?? ''}
                        aria-invalid={Boolean(fieldErrors.blanks)}
                        onChange={(event) => {
                          const val = event.target.value;
                          setBlankDrafts((current) => {
                            const next = Array.from({ length: Math.max(current.length, blankCount) }, (_, i) => current[i] ?? '');
                            next[index] = val;
                            return next;
                          });
                          updateFieldError('blanks');
                        }}
                        onBlur={(event) => {
                          const val = event.target.value;
                          const nextDrafts = Array.from({ length: Math.max(blankDrafts.length, blankCount) }, (_, i) =>
                            i === index ? val : (blankDrafts[i] ?? '')
                          );
                          setBlankDrafts(nextDrafts);
                          setBlankGroups(parseBlankDrafts(nextDrafts, blankCount));
                        }}
                        placeholder="Answer | alternative"
                      />
                    </div>
                  ))}
                  {fieldErrors.blanks && <span className="question-editor-error" role="alert">{fieldErrors.blanks}</span>}
                </fieldset>
              )}

              {questionType === 'essay' && (
                <div className="question-editor-field">
                  <label className="core-field__label" htmlFor="question-rubric">Grading rubric</label>
                  <textarea id="question-rubric" className="core-field__input" rows={3} value={String(config.rubric || '')} onChange={(event) => setConfig((current) => ({ ...current, rubric: event.target.value }))} />
                </div>
              )}

              {(questionType === 'numeric' || questionType === 'math_expression') && (() => {
                const Editor = getQuestionType(questionType).Editor;
                return (
                  <Editor
                    questionType={questionType}
                    config={config}
                    onChange={setConfig}
                    answerKey={acceptedAnswerDraft}
                    onAnswerKeyChange={setAcceptedAnswerDraft}
                    fieldErrors={fieldErrors}
                    onClearFieldError={updateFieldError}
                  />
                );
              })()}
            </div>
          </section>

          <section className="core-card question-editor-section">
            <div className="core-card__body">
              <h2 className="question-editor-section__title">{parsedQuestionId ? '3.' : '4.'} Scoring</h2>
              <div className="question-editor-scoring-grid">
                <div className="question-editor-field">
                  <label className="core-field__label" htmlFor="question-marks">Marks *</label>
                  <input id="question-marks" className="core-field__input" type="number" min="1" step="1" value={marks} aria-invalid={Boolean(fieldErrors.marks)} aria-describedby={fieldErrors.marks ? 'question-marks-error' : undefined} data-error-field="marks" onChange={(event) => {
                    setMarks(event.target.value);
                    updateFieldError('marks');
                  }} />
                  {fieldErrors.marks && <span className="question-editor-error" id="question-marks-error" role="alert">{fieldErrors.marks}</span>}
                </div>
                <div className="question-editor-field">
                  <label className="core-field__label" htmlFor="negative-marks">Negative marks</label>
                  <input id="negative-marks" className="core-field__input" type="number" min="0" step="any" value={negativeMarks} aria-invalid={Boolean(fieldErrors.negative_marks)} aria-describedby={fieldErrors.negative_marks ? 'negative-marks-error' : undefined} data-error-field="negative_marks" onChange={(event) => {
                    setNegativeMarks(event.target.value);
                    updateFieldError('negative_marks');
                  }} />
                  {fieldErrors.negative_marks && <span className="question-editor-error" id="negative-marks-error" role="alert">{fieldErrors.negative_marks}</span>}
                </div>
                <div className="question-editor-field">
                  <label className="core-field__label" htmlFor="question-difficulty">Difficulty</label>
                  <select id="question-difficulty" className="core-field__select" value={difficulty} onChange={(event) => setDifficulty(event.target.value)}>
                    <option value="easy">Easy</option><option value="medium">Medium</option><option value="hard">Hard</option>
                  </select>
                </div>
                <label className="core-field__check question-editor-required">
                  <input className="core-field__check-input" type="checkbox" checked={isRequired} onChange={(event) => setIsRequired(event.target.checked)} />
                  <span className="core-field__check-label">Required question</span>
                </label>
              </div>
            </div>
          </section>

          <details className="core-card question-editor-section question-editor-advanced">
            <summary className="core-card__body question-editor-advanced__summary">
              <span>
                <span className="question-editor-section__title">{parsedQuestionId ? '4.' : '5.'} Feedback</span>
                <span className="question-editor-section__hint">Advanced · explanation shown with answer feedback</span>
              </span>
              <span aria-hidden="true">⌄</span>
            </summary>
            <div className="core-card__body question-editor-advanced__body">
              <label className="core-field__label" htmlFor="question-explanation">Explanation</label>
              <textarea id="question-explanation" className="core-field__input" rows={3} value={explanation} onChange={(event) => setExplanation(event.target.value)} placeholder="Explain why the answer is correct" />
            </div>
          </details>

          <div className="question-editor-footer">
            <Link to={`/teacher/questions/${quizId}`} className="core-button core-button--outline-secondary">Cancel</Link>
            {parsedQuestionId && questionType !== 'essay' && (
              <Button
                type="button"
                variant="outline-danger"
                loading={regrading}
                disabled={saving}
                onClick={() => void handleRegrade()}
              >
                Regrade all attempts
              </Button>
            )}
            {!parsedQuestionId && <Button type="button" variant="outline-secondary" loading={saving} onClick={() => void handleSave('add')}>Save and add another</Button>}
            <Button type="submit" loading={saving} disabled={regrading}>Save</Button>
          </div>
        </form>

        <aside className="question-editor-preview question-editor-preview--desktop" aria-label="Live student preview">
          <h2 className="question-editor-section__title">Student preview</h2>
          <p className="question-editor-section__hint">This uses the same answer control students see.</p>
          {preview}
        </aside>
      </div>

      <details className="question-editor-preview-mobile">
        <summary>Preview as a student</summary>
        <div className="question-editor-preview-mobile__body">
          {preview}
        </div>
      </details>
    </div>
  );
};
