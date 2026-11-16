import { AppIcon } from '../../components/common/AppIcon';
import React, { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { studentApi } from '../../api/student';
import type { StudentQuizResultData, StudentReviewQuestion } from '../../types/student';
import { LoadingSpinner } from '../../components/common/LoadingSpinner';
import { Alert } from '../../components/common/Alert';
import { getQuestionType } from '../../question-types';
import { formatStudentDate } from '../../utils/studentDate';
import './student.css';

type QuestionStatus = 'correct' | 'incorrect' | 'not_answered' | 'awaiting_marking';

const formatResultNumber = (value: number) =>
  new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 }).format(value);

function getQuestionStatus(q: StudentReviewQuestion): QuestionStatus {
  if (q.is_pending_marking) {
    return 'awaiting_marking';
  }
  const isAnswerEmpty =
    q.student_answer === '' ||
    q.student_answer === null ||
    q.student_answer === undefined ||
    (Array.isArray(q.review_data?.student_answer) && q.review_data.student_answer.length === 0) ||
    (typeof q.review_data?.student_answer === 'string' && !q.review_data.student_answer.trim());

  if (isAnswerEmpty && !q.is_correct) {
    return 'not_answered';
  }
  return q.is_correct ? 'correct' : 'incorrect';
}

export const StudentQuizResult: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const [result, setResult] = useState<StudentQuizResultData | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [isPendingRelease, setIsPendingRelease] = useState<boolean>(false);
  const [submittedTime, setSubmittedTime] = useState<string | null>(null);
  const [showIncorrectOnly, setShowIncorrectOnly] = useState<boolean>(false);

  const loadResult = async () => {
    if (!id) return;
    try {
      setLoading(true);
      setError(null);
      setIsPendingRelease(false);
      const res = await studentApi.getStudentQuizResult(Number(id));
      if (res.results_available === false || res.results_released === false) {
        setIsPendingRelease(true);
        setSubmittedTime(res.submitted_at);
      }
      setResult(res);
    } catch (err: unknown) {
      const errorMsg = err instanceof Error ? err.message : 'Failed to load quiz results.';
      // Check if error is results not released (403 or code RESULTS_NOT_RELEASED)
      if (
        errorMsg.toLowerCase().includes('release results after marking') ||
        errorMsg.toLowerCase().includes('results are being held') ||
        errorMsg.toLowerCase().includes('not available yet')
      ) {
        setIsPendingRelease(true);
      } else {
        setError(errorMsg);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadResult();
  }, [id]);

  if (loading) {
    return (
      <div className="core-display-flex core-layout--justify-center core-space--padding-y-5" data-testid="student-quiz-result-loading">
        <LoadingSpinner size="lg" message="Loading your assessment results..." />
      </div>
    );
  }

  // 5. When results are not yet released
  if (isPendingRelease) {
    return (
      <div data-testid="student-quiz-result-pending" className="stu-result-pending-view">
        <div className="core-space--margin-bottom-3">
          <Link to="/student/attempts" className="stu-section-head__link">
            ← Back to Results
          </Link>
        </div>

        <div className="stu-card core-text--center core-space--padding-y-5 core-space--margin-bottom-4">
          <AppIcon name="clock" className="core-text--warning" style={{ fontSize: '3rem' }} aria-hidden="true" />
          <h2 className="core-type--weight-bold core-space--margin-top-3 core-space--margin-bottom-2" style={{ fontSize: '1.25rem', color: 'var(--stu-navy)' }}>
            Your teacher will release results after marking
          </h2>
          <p className="core-text--muted core-space--margin-bottom-3">
            {submittedTime
              ? `Submitted on ${formatStudentDate(submittedTime)}.`
              : 'Your attempt has been submitted successfully.'}
          </p>
          <Link to="/student/attempts" className="stu-btn-outline">
            View All Results →
          </Link>
        </div>
      </div>
    );
  }

  if (error || !result) {
    return (
      <div data-testid="student-quiz-result-error">
        <Alert variant="danger" dismissible={false}>
          <h5>Unable to load results</h5>
          <p className="core-space--margin-bottom-2">{error || 'Result details could not be retrieved.'}</p>
          <div className="core-display-flex core-layout--gap-2">
            <button className="stu-btn-outline" onClick={loadResult}>
              Retry
            </button>
            <Link to="/student/attempts" className="stu-btn-outline">
              Back to Results
            </Link>
          </div>
        </Alert>
      </div>
    );
  }

  const isProvisional = Boolean(result.has_pending_marking);

  // Calculate pass percentage and headline
  const passPercentage =
    result.total_marks > 0
      ? Math.round((result.passing_marks / result.total_marks) * 100)
      : 50;

  const headline = isProvisional
    ? 'Provisional'
    : result.is_passed
      ? 'Well done, you passed!'
      : `Not there yet. The pass mark is ${passPercentage}%.`;

  // Time taken formatting
  const getTimeTaken = () => {
    if (result.duration_minutes != null && result.duration_minutes > 0) {
      return `${result.duration_minutes} ${result.duration_minutes === 1 ? 'min' : 'mins'}`;
    }
    if (result.started_at && result.submitted_at) {
      const diffMins = Math.max(
        1,
        Math.round((new Date(result.submitted_at).getTime() - new Date(result.started_at).getTime()) / 60000)
      );
      return `${diffMins} mins`;
    }
    return null;
  };

  const timeTaken = getTimeTaken();

  // Unanswered count
  const unansweredCount =
    result.unanswered ??
    result.questions.filter((q) => {
      return (
        q.student_answer === '' ||
        q.student_answer === null ||
        q.student_answer === undefined ||
        (Array.isArray(q.review_data?.student_answer) && q.review_data.student_answer.length === 0)
      );
    }).length;

  // Filter questions for Question Review
  const filteredQuestions = showIncorrectOnly
    ? result.questions.filter((q) => getQuestionStatus(q) === 'incorrect')
    : result.questions;

  // SVG Score ring calculation
  const radius = 48;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (Math.min(100, Math.max(0, result.percentage)) / 100) * circumference;

  const renderStatusBadge = (status: QuestionStatus) => {
    switch (status) {
      case 'correct':
        return (
          <span className="stu-status-badge stu-status-badge--correct" data-testid="status-word-correct">
            <AppIcon name="circleCheck" aria-hidden="true" />
            <span>Correct</span>
          </span>
        );
      case 'incorrect':
        return (
          <span className="stu-status-badge stu-status-badge--incorrect" data-testid="status-word-incorrect">
            <AppIcon name="circleX" aria-hidden="true" />
            <span>Incorrect</span>
          </span>
        );
      case 'not_answered':
        return (
          <span className="stu-status-badge stu-status-badge--unanswered" data-testid="status-word-not-answered">
            <AppIcon name="circleHelp" aria-hidden="true" />
            <span>Not answered</span>
          </span>
        );
      case 'awaiting_marking':
        return (
          <span className="stu-status-badge stu-status-badge--flagged" data-testid="status-word-awaiting-marking">
            <AppIcon name="clock" aria-hidden="true" />
            <span>Awaiting marking</span>
          </span>
        );
    }
  };

  const scrollToReview = (e: React.MouseEvent) => {
    e.preventDefault();
    const elem = document.getElementById('question-review-section');
    if (elem) {
      elem.scrollIntoView({ behavior: 'smooth' });
    }
  };

  return (
    <div data-testid="student-quiz-result" className="stu-result-detail-view">
      {/* Top Back Navigation */}
      <div className="core-space--margin-bottom-3">
        <Link to="/student/attempts" className="stu-section-head__link" data-testid="back-to-results-link">
          ← Back to Results
        </Link>
      </div>

      {/* Header */}
      <div className="stu-welcome core-space--margin-bottom-4">
        <div className="stu-welcome__heading-row">
          <h1 className="stu-welcome__name" data-testid="result-quiz-title">{result.quiz_title}</h1>
          <span className="stu-badge stu-badge--sky">{result.subject_name || 'General'}</span>
        </div>
        <div className="stu-welcome__subtitle core-space--margin-top-1">
          <span>Student: {result.student_name}</span>
          {result.teacher_name && <span> • Instructor: {result.teacher_name}</span>}
        </div>
      </div>

      {/* 2. Result Detail Headline & Score Ring Card */}
      <div className="stu-result-headline-card" data-testid="result-score-card">
        {/* Score Ring */}
        <div className="stu-score-ring-container" data-testid="score-ring">
          <svg className="stu-score-ring-svg" viewBox="0 0 120 120">
            <circle
              cx="60"
              cy="60"
              r={radius}
              stroke="var(--stu-surface-alt, #e2e8f0)"
              strokeWidth="10"
              fill="transparent"
            />
            <circle
              cx="60"
              cy="60"
              r={radius}
              stroke={result.is_passed ? 'var(--stu-success, #16a34a)' : 'var(--stu-navy, #1e3a8a)'}
              strokeWidth="10"
              strokeDasharray={circumference}
              strokeDashoffset={strokeDashoffset}
              strokeLinecap="round"
              fill="transparent"
            />
          </svg>
          <div
            style={{
              position: 'absolute',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            {isProvisional ? (
              <>
                <span className="core-type--weight-bold" style={{ fontSize: '1.4rem', color: 'var(--stu-navy)' }} data-testid="score-percentage">
                  --
                </span>
                <span className="core-type--small core-text--muted" data-testid="score-marks">
                  Pending
                </span>
              </>
            ) : (
              <>
                <span className="core-type--weight-bold" style={{ fontSize: '1.4rem', color: 'var(--stu-navy)' }} data-testid="score-percentage">
                  {formatResultNumber(result.percentage)}%
                </span>
                <span className="core-type--small core-text--muted" data-testid="score-marks">
                  {formatResultNumber(result.score)} / {formatResultNumber(result.total_marks)}
                </span>
              </>
            )}
          </div>
        </div>

        {/* Headline, submitted date/time, time taken, unanswered count */}
        <div className="stu-result-headline-info">
          <h2
            className="stu-result-headline-title"
            style={{ color: result.is_passed ? 'var(--stu-success, #16a34a)' : 'var(--stu-navy)' }}
            data-testid="result-headline"
          >
            {headline}
          </h2>

          {isProvisional && (
            <p className="core-type--small core-text--muted core-space--margin-bottom-2" data-testid="provisional-notice">
              Awaiting teacher marking before your final result is available.
            </p>
          )}

          <div className="stu-result-headline-timing">
            {result.submitted_at && (
              <span data-testid="submitted-time">
                <AppIcon name="calendarDays" aria-hidden="true" className="core-space--margin-right-1" />
                Submitted {formatStudentDate(result.submitted_at)}
              </span>
            )}
            {timeTaken && (
              <span data-testid="time-taken">
                <AppIcon name="clock" aria-hidden="true" className="core-space--margin-right-1" />
                Time taken: {timeTaken}
              </span>
            )}
            <span data-testid="unanswered-count">
              <AppIcon name="circleHelp" aria-hidden="true" className="core-space--margin-right-1" />
              {unansweredCount} {unansweredCount === 1 ? 'question' : 'questions'} unanswered
            </span>
          </div>

          {/* 4. Action Buttons */}
          <div className="core-display-flex core-layout--align-center core-layout--gap-2 core-layout--wrap core-space--margin-top-3">
            <a
              href="#question-review-section"
              onClick={scrollToReview}
              className="stu-btn-outline"
              data-testid="action-review-answers"
            >
              Review my answers ↓
            </a>

            {result.can_attempt && (result.remaining_attempts ?? 0) > 0 && (
              <Link
                to={`/student/quizzes/${result.quiz_id}`}
                className="stu-btn-primary"
                data-testid="action-try-again"
              >
                Try again - {result.remaining_attempts} {result.remaining_attempts === 1 ? 'attempt' : 'attempts'} left
              </Link>
            )}

            {!isProvisional && (
              <a
                href={`/app/student/attempts/${result.attempt_id}/result/print`}
                target="_blank"
                rel="noopener noreferrer"
                className="stu-btn-outline"
                data-testid="action-print-result"
              >
                <AppIcon name="printer" className="core-space--margin-end-1" aria-hidden="true" />
                Print result
              </a>
            )}
          </div>
        </div>
      </div>

      {/* Section Scores Card */}
      {result.section_scores && result.section_scores.length > 0 && (
        <div className="stu-card core-space--margin-bottom-4" data-testid="section-scores-card">
          <h2 className="core-type--weight-bold core-space--margin-bottom-3" style={{ fontSize: '1.05rem', color: 'var(--stu-navy)' }}>
            Section scores
          </h2>
          <div className="core-display-flex core-layout--column core-layout--gap-2">
            {result.section_scores.map((section) => (
              <div
                key={section.section_id}
                className="core-display-flex core-layout--justify-between core-layout--align-center core-space--padding-y-2 core-border--bottom"
                data-testid={`section-score-item-${section.section_id}`}
              >
                <span className="core-type--weight-medium">{section.title}</span>
                <span className="core-type--weight-bold" data-testid={`section-score-${section.section_id}`}>
                  {formatResultNumber(section.score)} / {formatResultNumber(section.total_marks)} ({section.total_marks > 0 ? Math.round((section.score / section.total_marks) * 100) : 0}%)
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 3. Question-by-Question Review Section */}
      <div id="question-review-section" data-testid="question-review-section" className="stu-section-head core-space--margin-bottom-3">
        <div className="stu-section-head__title-group">
          <h2 className="stu-section-head__title">Question Review</h2>
          <p className="stu-section-head__subtitle">
            {result.questions.length} questions in this assessment
          </p>
        </div>

        {/* 'Show incorrect only' filter */}
        <label
          className="core-display-flex core-layout--align-center core-layout--gap-2"
          style={{ cursor: 'pointer', userSelect: 'none' }}
          data-testid="show-incorrect-only-toggle"
        >
          <input
            type="checkbox"
            checked={showIncorrectOnly}
            onChange={(e) => setShowIncorrectOnly(e.target.checked)}
            data-testid="show-incorrect-only-checkbox"
            style={{ width: '18px', height: '18px', cursor: 'pointer' }}
          />
          <span className="core-type--small core-type--weight-semibold">Show incorrect only</span>
        </label>
      </div>

      {!result.allow_review ? (
        <div className="stu-card core-text--center core-space--padding-y-4">
          <AppIcon name="info" className="core-text--muted" style={{ fontSize: '1.75rem' }} aria-hidden="true" />
          <p className="core-text--muted core-type--small core-space--margin-bottom-0 core-space--margin-top-2">
            Detailed question review is disabled by your instructor for this quiz.
          </p>
        </div>
      ) : filteredQuestions.length === 0 ? (
        <div className="stu-card core-text--center core-space--padding-y-4" data-testid="review-empty">
          <p className="core-text--muted core-type--small core-space--margin-bottom-0">
            {showIncorrectOnly
              ? 'Great job! You have no incorrect answers to display.'
              : 'No questions available for review.'}
          </p>
        </div>
      ) : (
        <div className="stu-card-list" data-testid="question-review-list">
          {filteredQuestions.map((q, idx) => {
            const status = getQuestionStatus(q);
            return (
              <div key={q.id} className="stu-card core-space--margin-bottom-3" data-testid={`question-review-item-${q.id}`}>
                <div className="core-display-flex core-layout--justify-between core-layout--align-center core-space--margin-bottom-2 core-layout--wrap core-layout--gap-2">
                  <h3 className="core-type--weight-bold core-space--margin-bottom-0" style={{ fontSize: '1rem', color: 'var(--stu-navy)' }}>
                    Question {idx + 1}
                  </h3>
                  {/* Status with both icon AND word */}
                  <div className="core-display-flex core-layout--align-center core-layout--gap-2">
                    {renderStatusBadge(status)}
                    {!q.is_pending_marking && (
                      <span className="core-type--small core-text--muted core-type--weight-bold">
                        {q.marks_obtained} / {q.marks} pts
                      </span>
                    )}
                  </div>
                </div>

                <p className="core-type--base core-type--weight-medium core-space--margin-bottom-3">
                  {q.question_text}
                </p>

                {(() => {
                  const Review = getQuestionType(q.question_type).Review;
                  return (
                    <Review
                      answer={q.review_data?.student_answer ?? q.student_answer}
                      correctAnswer={
                        result.show_correct_answers
                          ? q.review_data?.correct_answer ?? q.correct_answer
                          : null
                      }
                      choices={q.choices}
                      showCorrectAnswers={result.show_correct_answers}
                    />
                  );
                })()}

                {/* Explanation Callout */}
                {result.show_correct_answers && q.explanation && (
                  <div
                    className="core-space--margin-top-3 core-space--padding-2 core-radius core-type--small core-text--dark"
                    style={{
                      backgroundColor: 'var(--stu-surface-alt)',
                      border: '1px solid var(--stu-border)',
                    }}
                    data-testid={`explanation-${q.id}`}
                  >
                    <strong style={{ color: 'var(--stu-navy)' }}>
                      <AppIcon name="lightbulb" className="core-space--margin-end-1" aria-hidden="true" /> Explanation:
                    </strong>{' '}
                    {q.explanation}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default StudentQuizResult;
