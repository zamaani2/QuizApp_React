import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  bulkGradeAttempt,
  fetchGradingAttempt,
  fetchTeacherGradingQueue,
  updateQuizResponseGrade,
} from '../../api/teacher';
import type { GradingAttemptData, GradingQueueItem, GradingResponse } from '../../types';
import { Alert } from '../../components/common/Alert';
import { Button } from '../../components/common/Button';
import { LoadingSpinner } from '../../components/common/LoadingSpinner';
import { QuestionContent } from '../../components/common/QuestionContent';
import './teacher.css';

function formatQuestionType(questionType?: string): string {
  if (!questionType) return 'Manual';
  return questionType
    .split('_')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

function formatStudentAnswer(studentAnswer: unknown, fallback: string): string {
  if (studentAnswer === undefined || studentAnswer === null) {
    return fallback || 'No response provided.';
  }
  if (typeof studentAnswer === 'string') {
    return studentAnswer || 'No response provided.';
  }
  return JSON.stringify(studentAnswer, null, 2) || 'No response provided.';
}

function isRowDirty(
  resp: GradingResponse,
  scores: Record<number, string>,
  notes: Record<number, string>
): boolean {
  const currentScore = scores[resp.id];
  const currentNotes = notes[resp.id];
  if (currentScore === undefined && currentNotes === undefined) return false;
  const scoreDirty = currentScore !== undefined && currentScore !== String(resp.marks_awarded);
  const notesDirty = currentNotes !== undefined && currentNotes !== (resp.grading_notes || '');
  return scoreDirty || notesDirty;
}

export const GradingAttempt: React.FC = () => {
  const { attemptId } = useParams<{ attemptId: string }>();
  const id = Number(attemptId);
  const navigate = useNavigate();
  const location = useLocation();

  const [attempt, setAttempt] = useState<GradingAttemptData | null>(null);
  const [scores, setScores] = useState<Record<number, string>>({});
  const [notes, setNotes] = useState<Record<number, string>>({});
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState<number | null>(null);
  const [bulkSaving, setBulkSaving] = useState(false);
  const [savingNext, setSavingNext] = useState(false);
  const [includeAutoResponses, setIncludeAutoResponses] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [rowErrors, setRowErrors] = useState<Record<number, string>>({});
  const [message, setMessage] = useState<string | null>(null);

  const dirtyResponses = useMemo(() => {
    if (!attempt) return [];
    return attempt.responses.filter((resp) => isRowDirty(resp, scores, notes));
  }, [attempt, scores, notes]);

  const hasUnsavedChanges = dirtyResponses.length > 0;

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    setRowErrors({});
    try {
      const data = await fetchGradingAttempt(id, includeAutoResponses);
      setAttempt(data);
      setScores(Object.fromEntries(data.responses.map((response) => [response.id, String(response.marks_awarded)])));
      setNotes(Object.fromEntries(data.responses.map((response) => [response.id, response.grading_notes || ''])));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load submission for grading.');
    } finally {
      setLoading(false);
    }
  }, [id, includeAutoResponses]);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    const isBusy = savingId !== null || bulkSaving || savingNext;
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!hasUnsavedChanges || isBusy) return;
      event.preventDefault();
      event.returnValue = '';
    };

    const handleInternalNavigation = (event: MouseEvent) => {
      if (!hasUnsavedChanges || isBusy || event.defaultPrevented
        || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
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
      if (window.confirm('You have unsaved changes. Leave without saving?')) {
        navigate(nextPath);
      }
    };

    window.addEventListener('beforeunload', handleBeforeUnload);
    if (hasUnsavedChanges) {
      document.addEventListener('click', handleInternalNavigation, true);
    }
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
      document.removeEventListener('click', handleInternalNavigation, true);
    };
  }, [hasUnsavedChanges, savingId, bulkSaving, savingNext, location.hash, location.pathname, location.search, navigate]);

  async function submitGrade(responseId: number) {
    const rawMarks = scores[responseId];
    const marks = Number(rawMarks);
    if (!Number.isFinite(marks) || marks < 0) {
      setRowErrors((current) => ({ ...current, [responseId]: 'Enter a valid non-negative mark.' }));
      setError('Enter a valid non-negative mark.');
      return;
    }
    setSavingId(responseId);
    setError(null);
    setMessage(null);
    setRowErrors((current) => {
      if (!current[responseId]) return current;
      const next = { ...current };
      delete next[responseId];
      return next;
    });

    try {
      const currentNotes = notes[responseId] ?? '';
      const result = await updateQuizResponseGrade(responseId, marks, currentNotes);
      setMessage(result.message);
      const savedMarks = result.marks_awarded ?? marks;
      setScores((current) => ({ ...current, [responseId]: String(savedMarks) }));
      setAttempt((current) => {
        if (!current) return current;
        const nextResponses = current.responses.map((resp) => {
          if (resp.id === responseId) {
            return {
              ...resp,
              marks_awarded: savedMarks,
              grading_notes: currentNotes,
              is_graded: true,
              overridden: resp.auto_marks_awarded !== undefined
                && resp.auto_marks_awarded !== null,
            };
          }
          return resp;
        });
        const newScore = nextResponses.reduce((sum, r) => sum + (Number(r.marks_awarded) || 0), 0);
        return {
          ...current,
          score: newScore,
          responses: nextResponses,
        };
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save grade.');
    } finally {
      setSavingId(null);
    }
  }

  async function persistDirtyRows(): Promise<boolean> {
    if (!attempt) return false;
    const dirtyRows = attempt.responses.filter((resp) => isRowDirty(resp, scores, notes));
    if (dirtyRows.length === 0) {
      return true;
    }

    const localErrors: Record<number, string> = {};
    for (const resp of dirtyRows) {
      const marks = Number(scores[resp.id]);
      if (!Number.isFinite(marks) || marks < 0) {
        localErrors[resp.id] = 'Enter a valid non-negative mark.';
      } else if (marks > resp.question_marks) {
        localErrors[resp.id] = `Marks cannot exceed maximum marks (${resp.question_marks}).`;
      }
    }
    if (Object.keys(localErrors).length > 0) {
      setRowErrors((current) => ({ ...current, ...localErrors }));
      setError('Please correct the highlighted errors before saving.');
      return false;
    }

    const gradesPayload = dirtyRows.map((resp) => ({
      response_id: resp.id,
      marks_awarded: Number(scores[resp.id]),
      grading_notes: notes[resp.id] ?? '',
    }));

    try {
      const result = await bulkGradeAttempt(id, gradesPayload);
      const apiErrors = result.errors || [];
      const rowErrMap: Record<number, string> = {};
      const generalErrors: string[] = [];

      for (const errItem of apiErrors) {
        const match = errItem.match(/^Response\s+(\d+):\s*(.+)$/i);
        if (match) {
          rowErrMap[Number(match[1])] = match[2];
        } else {
          generalErrors.push(errItem);
        }
      }

      setRowErrors(rowErrMap);

      const succeededIds = new Set(
        dirtyRows.filter((resp) => !rowErrMap[resp.id]).map((resp) => resp.id)
      );

      if (succeededIds.size > 0) {
        setAttempt((current) => {
          if (!current) return current;
          const nextResponses = current.responses.map((resp) => {
            if (succeededIds.has(resp.id)) {
              return {
                ...resp,
                marks_awarded: Number(scores[resp.id]),
                grading_notes: notes[resp.id] ?? '',
                is_graded: true,
                overridden: resp.auto_marks_awarded !== undefined
                  && resp.auto_marks_awarded !== null,
              };
            }
            return resp;
          });
          const newScore = nextResponses.reduce((sum, r) => sum + (Number(r.marks_awarded) || 0), 0);
          return {
            ...current,
            score: newScore,
            responses: nextResponses,
          };
        });
      }

      if (apiErrors.length > 0) {
        setError(generalErrors.length > 0 ? generalErrors.join('; ') : result.message);
        return false;
      } else {
        setMessage(result.message || 'All changes saved successfully.');
        return true;
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save grades in bulk.');
      return false;
    }
  }

  async function handleSaveAll() {
    if (!hasUnsavedChanges) {
      setMessage('No unsaved changes.');
      return;
    }
    setBulkSaving(true);
    setError(null);
    setMessage(null);
    try {
      await persistDirtyRows();
    } finally {
      setBulkSaving(false);
    }
  }

  async function handleSaveAndNext() {
    setSavingNext(true);
    setError(null);
    setMessage(null);
    try {
      const ok = await persistDirtyRows();
      if (!ok) return;

      const queueResponse = await fetchTeacherGradingQueue(false);
      const queue = queueResponse.results || [];
      const currentIndex = queue.findIndex((item) => item.id === id);
      let nextAttempt: GradingQueueItem | undefined;
      if (currentIndex !== -1) {
        nextAttempt = queue.slice(currentIndex + 1).find((item) => item.id !== id && !item.is_graded);
      }
      if (!nextAttempt) {
        nextAttempt = queue.find((item) => item.id !== id && !item.is_graded);
      }

      if (nextAttempt) {
        navigate(`/teacher/grading/${nextAttempt.id}`);
      } else {
        navigate('/teacher/grading');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to proceed to next attempt.');
    } finally {
      setSavingNext(false);
    }
  }

  if (loading && !attempt) return <LoadingSpinner size="lg" message="Loading submission..." />;
  return (
    <div className="assessment-page core-container core-space--padding-y-4 teacher-grading-page">
      <div className="core-space--margin-bottom-3"><Link to="/teacher/grading">&larr; Back to grading queue</Link></div>
      <div className="core-display-flex core-layout--wrap core-layout--justify-between core-layout--align-center core-space--margin-bottom-3 core-layout--gap-2">
        <div>
          <h1 className="core-type--heading-3 core-space--margin-bottom-1">{attempt?.student_name ?? 'Submission'}</h1>
          {attempt && (
            <p className="core-text--muted core-space--margin-bottom-0 teacher-grade-summary">
              {attempt.quiz_title} · {attempt.admission_number} · Current score {attempt.score}/{attempt.total_marks}
            </p>
          )}
        </div>
        <div className="core-display-flex core-layout--gap-2 teacher-grade-actions">
          <Button
            variant="outline-primary"
            onClick={() => void handleSaveAll()}
            loading={bulkSaving}
            disabled={!hasUnsavedChanges || savingId !== null || savingNext}
          >
            Save all changes
          </Button>
          <Button
            variant="primary"
            onClick={() => void handleSaveAndNext()}
            loading={savingNext}
            disabled={savingId !== null || bulkSaving}
          >
            Save and next ungraded attempt
          </Button>
        </div>
      </div>

      {error && <Alert variant="danger" dismissible onDismiss={() => setError(null)}>{error}</Alert>}
      {message && <Alert variant="success" dismissible onDismiss={() => setMessage(null)}>{message}</Alert>}

      {attempt && (
        <label className="core-field__check core-space--margin-bottom-3">
          <input
            className="core-field__check-input"
            type="checkbox"
            checked={includeAutoResponses}
            onChange={(event) => setIncludeAutoResponses(event.target.checked)}
          />
          <span className="core-field__check-label">Show auto-graded answers</span>
        </label>
      )}

      {attempt && (attempt.responses.length ? attempt.responses.map((response, index) => (
        <section className="core-card core-shadow--sm core-border--none core-space--margin-bottom-3 teacher-grade-card" key={response.id}>
          <div className="core-card__header core-surface--white core-display-flex core-layout--justify-between teacher-grade-card__header">
            <strong>{formatQuestionType(response.question_type)} response {index + 1}</strong>
            <span className="core-badge core-surface--secondary teacher-status-badge teacher-status-badge--grading">
              {response.overridden
                ? 'Overridden'
                : response.is_graded
                  ? 'Graded'
                  : response.auto_marks_awarded !== undefined && response.auto_marks_awarded !== null
                    ? 'Auto-graded'
                    : 'Needs grading'}
            </span>
          </div>
          <div className="core-card__body">
            <div className="core-type--weight-semibold"><QuestionContent text={response.question_text} /></div>
            {response.auto_marks_awarded !== undefined && response.auto_marks_awarded !== null && (
              <p className="core-text--muted">
                Auto score: {response.auto_marks_awarded}/{response.question_marks}
              </p>
            )}
            <pre className="core-surface--light core-radius core-space--padding-3 core-space--margin-bottom-3 teacher-answer-surface" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', fontFamily: 'inherit' }}>
              {formatStudentAnswer(response.student_answer, response.text_answer)}
            </pre>
            <div className="core-grid core-grid--gap-3">
              <div className="core-grid__span-md-3">
                <label className="core-field__label" htmlFor={`marks-${response.id}`}>Marks (maximum {response.question_marks})</label>
                <input
                  id={`marks-${response.id}`}
                  className="core-field__input"
                  type="number"
                  min="0"
                  max={response.question_marks}
                  step="0.1"
                  value={scores[response.id] ?? '0'}
                  aria-invalid={Boolean(rowErrors[response.id])}
                  onChange={(event) => {
                    setScores((current) => ({ ...current, [response.id]: event.target.value }));
                    if (rowErrors[response.id]) {
                      setRowErrors((current) => {
                        const next = { ...current };
                        delete next[response.id];
                        return next;
                      });
                    }
                  }}
                />
                {rowErrors[response.id] && (
                  <div className="core-text--danger core-type--small core-space--margin-top-1" role="alert">
                    {rowErrors[response.id]}
                  </div>
                )}
              </div>
              <div className="core-grid__span-md-9">
                <label className="core-field__label" htmlFor={`notes-${response.id}`}>Grading notes</label>
                <textarea
                  id={`notes-${response.id}`}
                  className="core-field__input"
                  rows={2}
                  value={notes[response.id] ?? ''}
                  onChange={(event) => setNotes((current) => ({ ...current, [response.id]: event.target.value }))}
                />
              </div>
            </div>
          </div>
          <div className="core-card__footer core-surface--white core-text--end teacher-grade-card__footer">
            <Button
              onClick={() => void submitGrade(response.id)}
              loading={savingId === response.id}
              disabled={bulkSaving || savingNext}
            >
              {response.is_graded ? 'Update grade' : 'Save grade'}
            </Button>
          </div>
        </section>
      )) : <Alert variant="info">
        {includeAutoResponses
          ? 'There are no responses in this submission.'
          : 'There are no responses requiring manual grading in this submission.'}
      </Alert>)}

      {attempt && attempt.responses.length > 1 && (
        <div className="core-display-flex core-layout--justify-end core-layout--gap-2 core-space--margin-top-3 teacher-grade-actions">
          <Button
            variant="outline-primary"
            onClick={() => void handleSaveAll()}
            loading={bulkSaving}
            disabled={!hasUnsavedChanges || savingId !== null || savingNext}
          >
            Save all changes
          </Button>
          <Button
            variant="primary"
            onClick={() => void handleSaveAndNext()}
            loading={savingNext}
            disabled={savingId !== null || bulkSaving}
          >
            Save and next ungraded attempt
          </Button>
        </div>
      )}

      {loading && <LoadingSpinner message="Refreshing grades..." />}
    </div>
  );
};
