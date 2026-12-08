import React, { useEffect, useState } from 'react';
import {
  assignQuizQuestions,
  createQuizQuestionGroup,
  deleteQuizQuestionGroup,
  reorderQuizQuestionGroups,
  updateQuizQuestionGroup,
} from '../../api/teacher';
import type { QuizDetailData, QuestionDetailItem } from '../../types';
import { Alert } from '../../components/common/Alert';
import { Button } from '../../components/common/Button';
import { insertMarkdownTable } from '../../utils/markdownTable';
import './SectionBuilder.css';

interface QuizWidePassagesDrawerProps {
  quiz: QuizDetailData;
  onUpdated: () => Promise<void>;
  onClose: () => void;
}

export const QuizWidePassagesDrawer: React.FC<QuizWidePassagesDrawerProps> = ({
  quiz,
  onUpdated,
  onClose,
}) => {
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [working, setWorking] = useState(false);
  const [targetGroupId, setTargetGroupId] = useState('');
  const [selectedQuestionIds, setSelectedQuestionIds] = useState<number[]>([]);
  const [formRevision, setFormRevision] = useState(0);
  const groups = quiz.unsectioned_groups ?? [];
  const unsectionedQuestions = quiz.questions.filter((question) => question.section_id == null);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape' && !working) onClose();
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose, working]);

  useEffect(() => {
    const availableIds = new Set(
      quiz.questions
        .filter((question) => question.section_id == null)
        .map((question) => question.id)
    );
    setSelectedQuestionIds((selected) => {
      const current = selected.filter((id) => availableIds.has(id));
      return current.length === selected.length ? selected : current;
    });
  }, [quiz.questions]);

  async function run(action: () => Promise<unknown>, successMessage: string): Promise<boolean> {
    setWorking(true);
    setError(null);
    setMessage(null);
    try {
      await action();
      await onUpdated();
      setFormRevision((revision) => revision + 1);
      setMessage(successMessage);
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update quiz-wide passages.');
      return false;
    } finally {
      setWorking(false);
    }
  }

  async function addPassage(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const formData = new FormData(form);
    if (await run(() => createQuizQuestionGroup(quiz.id, {
      section_id: null,
      title: String(formData.get('title') || ''),
      stimulus_text: String(formData.get('stimulus_text') || ''),
    }), 'Quiz-wide passage added.')) form.reset();
  }

  async function savePassage(event: React.FormEvent<HTMLFormElement>, groupId: number) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    await run(() => updateQuizQuestionGroup(quiz.id, groupId, {
      section_id: null,
      title: String(formData.get('title') || ''),
      stimulus_text: String(formData.get('stimulus_text') || ''),
    }), 'Quiz-wide passage saved.');
  }

  function insertPassageTable(event: React.MouseEvent<HTMLButtonElement>) {
    const textarea = event.currentTarget.form?.querySelector<HTMLTextAreaElement>(
      'textarea[name="stimulus_text"]'
    );
    if (!textarea) {
      setError('Unable to find the shared passage text field.');
      return;
    }

    const insertion = insertMarkdownTable(
      textarea.value,
      textarea.selectionStart,
      textarea.selectionEnd
    );
    textarea.value = insertion.text;
    textarea.focus();
    textarea.setSelectionRange(insertion.cursor, insertion.cursor);
  }

  async function assignQuestions(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedQuestionIds.length) return;
    await run(() => assignQuizQuestions(quiz.id, {
      question_ids: selectedQuestionIds,
      section_id: null,
      group_id: targetGroupId ? Number(targetGroupId) : null,
    }), targetGroupId
      ? 'Questions assigned to the quiz-wide passage.'
      : 'Shared-passage assignment cleared.');
  }

  function toggleQuestion(questionId: number) {
    setSelectedQuestionIds((selected) => selected.includes(questionId)
      ? selected.filter((id) => id !== questionId)
      : [...selected, questionId]);
  }

  function toggleAllQuestions() {
    setSelectedQuestionIds((selected) => (
      selected.length === unsectionedQuestions.length
        ? []
        : unsectionedQuestions.map((question) => question.id)
    ));
  }

  async function movePassage(index: number, delta: number) {
    const reordered = [...groups];
    const target = index + delta;
    if (target < 0 || target >= reordered.length) return;
    [reordered[index], reordered[target]] = [reordered[target], reordered[index]];
    await run(
      () => reorderQuizQuestionGroups(quiz.id, null, reordered.map((group) => group.id)),
      'Quiz-wide passage order saved.'
    );
  }

  function questionLabel(question: QuestionDetailItem) {
    return `Question ${question.order}: ${question.question_text}`;
  }

  return (
    <div
      className="quiz-section-drawer-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !working) onClose();
      }}
    >
      <section
        id="quiz-wide-passages-drawer"
        className="quiz-section-drawer"
        role="dialog"
        aria-modal="true"
        aria-labelledby="quiz-wide-passages-title"
      >
        <header className="quiz-section-drawer__header">
          <div>
            <p>Quiz content</p>
            <h2 id="quiz-wide-passages-title">Quiz-wide passages</h2>
          </div>
          <button
            type="button"
            className="quiz-section-drawer__close"
            aria-label="Close quiz-wide passages"
            onClick={onClose}
            disabled={working}
          >
            ×
          </button>
        </header>

        <div className="quiz-section-drawer__body">
          {error && <Alert variant="danger" dismissible onDismiss={() => setError(null)}>{error}</Alert>}
          {message && <Alert variant="success" dismissible onDismiss={() => setMessage(null)}>{message}</Alert>}

          <section className="quiz-section-drawer__assignment" aria-labelledby="wide-passage-assignment-title">
            <form
              className="quiz-wide-passages-drawer__assignment-form"
              onSubmit={(event) => void assignQuestions(event)}
            >
              <div className="quiz-section-drawer__block-heading">
                <h3 id="wide-passage-assignment-title">Assign unsectioned questions</h3>
                <span>{selectedQuestionIds.length} selected</span>
              </div>
              <p>
                Choose a quiz-wide passage and the questions that should appear with it. These questions remain outside sections.
              </p>
              <label htmlFor="wide-passage-assignment-group">Quiz-wide passage</label>
              <select
                id="wide-passage-assignment-group"
                className="core-field__select"
                value={targetGroupId}
                disabled={working}
                onChange={(event) => setTargetGroupId(event.currentTarget.value)}
              >
                <option value="">No shared passage (clear assignment)</option>
                {groups.map((group) => (
                  <option key={group.id} value={group.id}>{group.title}</option>
                ))}
              </select>

              {unsectionedQuestions.length ? (
                <fieldset className="quiz-wide-passages-drawer__question-list" disabled={working}>
                  <legend>Unsectioned questions</legend>
                  <label className="quiz-wide-passages-drawer__question quiz-wide-passages-drawer__select-all">
                    <input
                      type="checkbox"
                      checked={selectedQuestionIds.length === unsectionedQuestions.length}
                      onChange={toggleAllQuestions}
                      aria-label="Select all unsectioned questions"
                    />
                    <strong>Select all questions</strong>
                  </label>
                  {unsectionedQuestions.map((question) => (
                    <label className="quiz-wide-passages-drawer__question" key={question.id}>
                      <input
                        type="checkbox"
                        checked={selectedQuestionIds.includes(question.id)}
                        onChange={() => toggleQuestion(question.id)}
                        aria-label={questionLabel(question)}
                      />
                      <span>
                        <strong>Question {question.order}</strong>
                        <span>{question.question_text}</span>
                      </span>
                    </label>
                  ))}
                </fieldset>
              ) : (
                <p className="core-text--muted">
                  There are no unsectioned questions to assign. Use Manage sections to move questions to No section first.
                </p>
              )}
              <Button
                size="sm"
                variant="primary"
                disabled={working || selectedQuestionIds.length === 0}
                loading={working}
                type="submit"
              >
                Assign selected questions
              </Button>
            </form>
          </section>

          <section className="quiz-section-drawer__section-list" aria-label="Manage quiz-wide passages">
            <h3>Passages ({groups.length})</h3>
            {groups.map((group, index) => (
              <details className="quiz-section-drawer__stimulus" key={`${group.id}-${formRevision}`}>
                <summary>{group.title}</summary>
                <form
                  className="core-grid core-grid--gap-2"
                  onSubmit={(event) => void savePassage(event, group.id)}
                >
                  <label className="core-grid__span-12">
                    <span className="core-field__label">Passage title</span>
                    <input className="core-field__input" name="title" required defaultValue={group.title} disabled={working} />
                  </label>
                  <label className="core-grid__span-12">
                    <span className="core-field__label">Passage text</span>
                    <textarea className="core-field__input" name="stimulus_text" rows={4} defaultValue={group.stimulus_text} disabled={working} />
                  </label>
                  <span className="core-text--muted core-grid__span-12">Markdown tables are supported; use | between columns and a --- separator row.</span>
                  <div className="core-grid__span-12">
                    <Button type="button" size="sm" variant="outline-secondary" disabled={working} onClick={insertPassageTable}>Insert table</Button>
                  </div>
                  <div className="quiz-section-drawer__form-actions">
                    <Button type="button" size="sm" variant="outline-secondary" disabled={working || index === 0} onClick={() => void movePassage(index, -1)} aria-label={`Move ${group.title} up`}>Move up</Button>
                    <Button type="button" size="sm" variant="outline-secondary" disabled={working || index === groups.length - 1} onClick={() => void movePassage(index, 1)} aria-label={`Move ${group.title} down`}>Move down</Button>
                    <Button size="sm" type="submit" variant="secondary" disabled={working}>Save passage</Button>
                    <Button size="sm" type="button" variant="outline-danger" disabled={working} onClick={() => void run(() => deleteQuizQuestionGroup(quiz.id, group.id), 'Quiz-wide passage deleted.')}>Delete</Button>
                  </div>
                </form>
              </details>
            ))}

            <details className="quiz-section-drawer__add-stimulus">
              <summary>Add a quiz-wide passage</summary>
              <form className="core-grid core-grid--gap-2" onSubmit={(event) => void addPassage(event)}>
                <label className="core-grid__span-12">
                  <span className="core-field__label">Passage title</span>
                  <input className="core-field__input" name="title" required defaultValue="Shared passage" disabled={working} />
                </label>
                <label className="core-grid__span-12">
                  <span className="core-field__label">Passage text</span>
                  <textarea className="core-field__input" name="stimulus_text" rows={4} required disabled={working} />
                </label>
                <span className="core-text--muted core-grid__span-12">Markdown tables are supported; use | between columns and a --- separator row.</span>
                <div className="core-grid__span-12">
                  <Button type="button" size="sm" variant="outline-secondary" disabled={working} onClick={insertPassageTable}>Insert table</Button>
                </div>
                <div className="core-grid__span-12">
                  <Button size="sm" type="submit" disabled={working}>Add quiz-wide passage</Button>
                </div>
              </form>
            </details>
          </section>
        </div>

        <footer className="quiz-section-drawer__footer">
          <span>{unsectionedQuestions.length} unsectioned question{unsectionedQuestions.length === 1 ? '' : 's'} available</span>
          <Button variant="primary" onClick={onClose} disabled={working}>Done</Button>
        </footer>
      </section>
    </div>
  );
};
