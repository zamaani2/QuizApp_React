import { AppIcon } from '../../components/common/AppIcon';
import React, { useEffect, useState } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { studentApi } from '../../api/student';
import type { StudentQuizDetail as IStudentQuizDetail } from '../../types/student';
import { Badge } from '../../components/common/Badge';
import { Alert } from '../../components/common/Alert';
import { Button } from '../../components/common/Button';
import { Card } from '../../components/common/Card';
import { Modal } from '../../components/common/Modal';
import { AssessmentCardSkeleton } from '../../components/common/Skeleton';
import { StatCard } from '../../components/common/StatCard';
import './student.css';

export const StudentQuizDetail: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const [quiz, setQuiz] = useState<IStudentQuizDetail | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const [password, setPassword] = useState<string>('');
  const [showPassword, setShowPassword] = useState<boolean>(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);

  const [instructionsRead, setInstructionsRead] = useState<boolean>(false);
  const [showTimedConfirm, setShowTimedConfirm] = useState<boolean>(false);

  const [starting, setStarting] = useState<boolean>(false);
  const [startError, setStartError] = useState<string | null>(null);

  const loadDetail = async () => {
    if (!id) return;
    try {
      setLoading(true);
      setError(null);
      const res = await studentApi.getStudentQuizDetail(Number(id));
      setQuiz(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load quiz details.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDetail();
  }, [id]);

  const handleStartOrResume = async () => {
    if (!id) return;
    try {
      setStarting(true);
      setStartError(null);
      setPasswordError(null);
      const res = await studentApi.startStudentQuiz(Number(id), password);
      if (res.success && res.attempt_id) {
        navigate(`/student/take/${res.attempt_id}`);
      } else {
        const msg = res.message || 'Unable to start quiz.';
        if (msg.toLowerCase().includes('password')) {
          setPasswordError(msg);
        } else {
          setStartError(msg);
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to start quiz.';
      if (msg.toLowerCase().includes('password')) {
        setPasswordError(msg);
      } else {
        setStartError(msg);
      }
    } finally {
      setStarting(false);
    }
  };

  if (loading) {
    return (
      <div
        className="stu-card-list max-w-3xl"
        data-testid="student-quiz-detail-loading"
        aria-busy="true"
        role="status"
        aria-label="Loading quiz details"
      >
        <AssessmentCardSkeleton />
      </div>
    );
  }

  if (error || !quiz) {
    return (
      <div data-testid="student-quiz-detail-error">
        <Alert variant="danger" dismissible={false}>
          <h2 className="text-base font-semibold">Unable to load quiz</h2>
          <p className="core-space--margin-bottom-2">{error || 'Quiz not found or not assigned to your class.'}</p>
          <div className="core-display-flex core-layout--gap-2">
            <Button variant="outline-danger" size="sm" onClick={loadDetail}>
              Retry
            </Button>
            <Button asChild size="sm" variant="outline-secondary">
              <Link to="/student/quizzes">Back to Available Quizzes</Link>
            </Button>
          </div>
        </Alert>
      </div>
    );
  }

  const isTimed = (quiz.duration_minutes > 0) || (quiz.sections?.some((s) => (s.time_limit || 0) > 0) ?? false);
  const isStartDisabled =
    (isTimed && !instructionsRead) ||
    (quiz.require_password && !quiz.in_progress_attempt_id && !password.trim()) ||
    !quiz.can_attempt;

  const formatSeconds = (seconds: number): string => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
  };

  const formatScheduleDateTime = (dateStr: string): string => {
    const date = new Date(dateStr);
    return date.toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  };

  const getRelativeHint = (dateStr: string): string | null => {
    const diffMs = new Date(dateStr).getTime() - Date.now();
    if (diffMs <= 0) return 'Closed';
    const diffHours = Math.round(diffMs / (1000 * 60 * 60));
    if (diffHours <= 48) {
      if (diffHours < 1) return 'Closes in less than 1 hour';
      if (diffHours === 1) return 'Closes in 1 hour';
      if (diffHours < 24) return `Closes in ${diffHours} hours`;
      const days = Math.round(diffHours / 24);
      return `Closes in ${days} ${days === 1 ? 'day' : 'days'}`;
    }
    return null;
  };

  const onStartButtonClick = () => {
    if (quiz.require_password && !quiz.in_progress_attempt_id && !password.trim()) {
      setPasswordError('Password is required.');
      return;
    }
    if (isTimed) {
      setShowTimedConfirm(true);
    } else {
      handleStartOrResume();
    }
  };

  return (
    <div data-testid="student-quiz-detail" className="stu-quiz-detail-view">
      {/* 1. Back Link */}
      <div className="core-space--margin-bottom-3">
        <Link to="/student/quizzes" className="stu-section-head__link" data-testid="back-to-quizzes-link">
          ← Back to Available Quizzes
        </Link>
      </div>

      {/* Screen Title & Title with Subject Chip and Teacher */}
      <div className="stu-welcome core-space--margin-bottom-4">
        <div className="core-type--small core-text--muted core-type--uppercase core-type--weight-bold core-space--margin-bottom-1 stu-eyebrow-text">
          Before you start
        </div>
        <div className="stu-welcome__heading-row">
          <h1 className="stu-welcome__name" data-testid="quiz-title">
            {quiz.title}
          </h1>
          <Badge variant="primary" data-testid="quiz-subject-badge">
            {quiz.subject_name}
          </Badge>
        </div>
        <p className="stu-welcome__subtitle core-space--margin-top-1">
          Teacher: {quiz.teacher_name}
        </p>
      </div>

      {startError && (
        <Alert variant="danger" dismissible onDismiss={() => setStartError(null)} className="core-space--margin-bottom-4">
          {startError}
        </Alert>
      )}

      {/* 2. Three Fact Tiles */}
      <div className="stu-stats-grid core-space--margin-bottom-4" data-testid="fact-tiles">
        <div data-testid="fact-tile-time">
          <StatCard
            label="Time limit"
            value={quiz.duration_minutes > 0 ? `${quiz.duration_minutes} min` : 'Untimed'}
            className="h-full p-3 text-center"
          />
        </div>

        <div data-testid="fact-tile-structure">
          <StatCard
            label={quiz.sections && quiz.sections.length > 0 ? 'Sections' : 'Questions'}
            value={
              quiz.sections && quiz.sections.length > 0
                ? `${quiz.sections.length} ${quiz.sections.length === 1 ? 'section' : 'sections'}`
                : `${quiz.total_questions} questions`
            }
            className="h-full p-3 text-center"
          />
        </div>

        <div data-testid="fact-tile-attempts">
          <StatCard
            label="Attempts left"
            value={`${quiz.remaining_attempts} left`}
            className="h-full p-3 text-center"
          />
        </div>
      </div>

      {/* 3. 'How it works' Card */}
      <Card className="stu-card core-space--margin-bottom-4" data-testid="how-it-works-card">
        <h2 className="core-type--weight-bold core-space--margin-bottom-3 stu-card__title--md stu-text-navy">
          How it works
        </h2>
        {quiz.sections && quiz.sections.length > 0 ? (
          <div className="core-display-flex core-layout--column core-layout--gap-2">
            {quiz.sections.map((section, idx) => (
              <div
                key={section.id || idx}
                className="core-space--padding-3 core-radius stu-panel-alt"
                data-testid={`section-summary-${section.id || idx}`}
              >
                <div className="core-display-flex core-layout--justify-between core-layout--align-center core-space--margin-bottom-1">
                  <h3 className="core-type--weight-bold core-space--margin-bottom-0" style={{ fontSize: '0.95rem' }}>
                    {section.title}
                  </h3>
                  {section.time_limit ? (
                    <Badge variant="secondary">
                      {section.time_limit} min
                    </Badge>
                  ) : null}
                </div>
                <div className="core-type--small core-text--muted core-display-flex core-layout--gap-2 core-layout--align-center">
                  <span>{section.question_count} {section.question_count === 1 ? 'question' : 'questions'}</span>
                  <span>•</span>
                  <span>
                    {section.choose_n
                      ? `Answer ${section.choose_n} of ${section.question_count}`
                      : `Answer all ${section.question_count}`}
                  </span>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div
            className="core-space--padding-3 core-radius stu-panel-alt"
          >
            <div className="core-display-flex core-layout--justify-between core-layout--align-center core-space--margin-bottom-1">
              <h3 className="core-type--weight-bold core-space--margin-bottom-0 stu-card__title--sm">
                All Questions
              </h3>
              {quiz.duration_minutes > 0 && (
                <Badge variant="secondary">
                  {quiz.duration_minutes} min
                </Badge>
              )}
            </div>
            <div className="core-type--small core-text--muted core-display-flex core-layout--gap-2 core-layout--align-center">
              <span>{quiz.total_questions} {quiz.total_questions === 1 ? 'question' : 'questions'}</span>
              <span>•</span>
              <span>Answer all {quiz.total_questions}</span>
            </div>
          </div>
        )}
      </Card>

      {/* 4. Short Rules List */}
      <Card className="stu-card core-space--margin-bottom-4" data-testid="short-rules-card">
        <h2 className="core-type--weight-bold core-space--margin-bottom-2 stu-card__title--md stu-text-navy">
          Assessment Rules
        </h2>
        <ul className="stu-rules-list">
          <li>The timer starts when you press Start.</li>
          <li>Timed sections lock when you move on or time ends.</li>
          <li>Answers save automatically as you work.</li>
          <li>
            {quiz.results_policy === 'immediate' || quiz.show_results_immediately
              ? 'Results are shown immediately after submission.'
              : 'Results are released by your teacher after review.'}
          </li>
        </ul>
      </Card>

      {/* 5. Availability dates and closing hint */}
      {(quiz.available_from || quiz.available_until) && (
        <Card className="stu-card core-space--margin-bottom-4" data-testid="closing-schedule-card">
          <div className="core-display-flex core-layout--justify-between core-layout--align-center core-layout--wrap core-layout--gap-2">
            <div>
              {quiz.available_from && (
                <div className="core-space--margin-bottom-2">
                  <div className="core-type--small core-text--muted core-type--weight-bold">Available From</div>
                  <div className="core-type--base core-type--weight-bold core-space--margin-top-1" data-testid="opening-datetime">
                    {formatScheduleDateTime(quiz.available_from)}
                  </div>
                </div>
              )}
              {quiz.available_until && (
                <>
                  <div className="core-type--small core-text--muted core-type--weight-bold">
                    Closing Date &amp; Time
                  </div>
                  <div className="core-type--base core-type--weight-bold core-space--margin-top-1" data-testid="closing-datetime">
                    {formatScheduleDateTime(quiz.available_until)}
                  </div>
                </>
              )}
            </div>
            {quiz.available_until && getRelativeHint(quiz.available_until) && (
              <Badge variant="warning" data-testid="closing-relative-hint">
                {getRelativeHint(quiz.available_until)}
              </Badge>
            )}
          </div>
        </Card>
      )}

      {/* 6. Teacher's Instructions */}
      <Card className="stu-card core-space--margin-bottom-4" data-testid="teacher-instructions-card">
        <h2 className="core-type--weight-bold core-space--margin-bottom-2 stu-card__title--md stu-text-navy">
          Teacher's Instructions
        </h2>
        {quiz.instructions ? (
          <div
            className="core-space--padding-3 core-radius core-space--margin-bottom-2 stu-panel-alt"
          >
            <p className="core-space--margin-bottom-0 core-space--pre-line stu-text-secondary">
              {quiz.instructions}
            </p>
          </div>
        ) : (
          <p className="core-text--muted core-type--small core-space--margin-bottom-2">
            No specific instructions provided.
          </p>
        )}
        {quiz.description && (
          <p className="core-type--small core-text--muted core-space--margin-bottom-0">
            {quiz.description}
          </p>
        )}
      </Card>

      {/* 7. Password Field with Show/Hide and Error beside the field */}
      {quiz.require_password && !quiz.in_progress_attempt_id && (
        <Card className="stu-card core-space--margin-bottom-4" data-testid="password-card">
          <label
            htmlFor="quiz-password"
            className="core-field__label core-type--small core-type--weight-bold stu-text-navy"
          >
            Quiz Access Password:
          </label>
          <div className="stu-password-row core-space--margin-top-1">
            <div className="stu-password-input-wrapper">
              <input
                id="quiz-password"
                data-testid="quiz-password-input"
                type={showPassword ? 'text' : 'password'}
                className={`core-field__input stu-password-input ${passwordError ? 'stu-password-input--error' : ''}`}
                placeholder="Enter password"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (passwordError) setPasswordError(null);
                }}
              />
              <button
                type="button"
                className="stu-password-toggle-btn"
                data-testid="password-toggle-btn"
                onClick={() => setShowPassword(!showPassword)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                <AppIcon name={showPassword ? 'eyeOff' : 'eye'} />
              </button>
            </div>
            {passwordError && (
              <span
                className="stu-field-error"
                data-testid="password-error"
                role="alert"
              >
                {passwordError}
              </span>
            )}
          </div>
        </Card>
      )}

      {/* 8. Instructions Checkbox (Required for timed quizzes) */}
      {!quiz.in_progress_attempt_id && quiz.can_attempt && (
        <Card className="stu-card core-space--margin-bottom-4" data-testid="instructions-agreement-card">
          <label
            className="core-display-flex core-layout--align-center core-layout--gap-2 stu-cursor-pointer stu-user-select-none"
          >
            <input
              type="checkbox"
              id="instructions-checkbox"
              data-testid="instructions-checkbox"
              checked={instructionsRead}
              onChange={(e) => setInstructionsRead(e.target.checked)}
              className="stu-checkbox-control"
            />
            <span className="core-type--base core-type--weight-medium">
              I have read the instructions
              {isTimed && <span className="core-text--danger"> *</span>}
            </span>
          </label>
          {isTimed && !instructionsRead && (
            <p className="core-type--small core-text--muted core-space--margin-top-1 core-space--margin-bottom-0">
              Required before starting this timed quiz.
            </p>
          )}
        </Card>
      )}

      {/* 9. Past Attempts */}
      {quiz.past_attempts.length > 0 && (
        <div className="core-space--margin-bottom-4">
          <div className="stu-section-head">
            <div className="stu-section-head__title-group">
              <h2 className="stu-section-head__title">Your Past Attempts</h2>
              <p className="stu-section-head__subtitle">History for this assessment</p>
            </div>
          </div>
          <div className="stu-card-list">
            {quiz.past_attempts.map((att) => (
              <Card key={att.id} className="stu-result-card">
                <div className="stu-result-card__info">
                  <h3 className="stu-result-card__title">Attempt #{att.attempt_number}</h3>
                  <div className="stu-result-card__sub">
                    {att.results_available && att.is_submitted ? (
                      <span>Score: {att.score} / {att.total_marks}</span>
                    ) : att.is_submitted ? (
                      <span>Results are waiting for your teacher.</span>
                    ) : null}
                    {att.submitted_at && <span> • {new Date(att.submitted_at).toLocaleDateString()}</span>}
                  </div>
                </div>

                <div className="stu-result-card__score-box">
                  {att.results_available && att.is_submitted ? (
                    <Badge variant={att.is_passed ? 'success' : 'secondary'}>
                      {att.percentage}% ({att.is_passed ? 'Passed' : 'Not yet passed'})
                    </Badge>
                  ) : att.is_submitted ? (
                    <Badge variant="warning">Results pending</Badge>
                  ) : null}
                  {att.is_submitted && att.results_available ? (
                    <Link
                      to={`/student/attempts/${att.id}/result`}
                      className="stu-section-head__link stu-action-link-small"
                    >
                      Review →
                    </Link>
                  ) : !att.is_submitted ? (
                    <Link
                      to={`/student/take/${att.id}`}
                      className="stu-section-head__link core-text--warning stu-action-link-small"
                    >
                      Resume →
                    </Link>
                  ) : null}
                </div>
                </Card>
            ))}
          </div>
        </div>
      )}

      {/* 10. Sticky Bottom Bar with Start / Resume */}
      <div className="stu-detail-sticky-bar" data-testid="detail-bottom-bar">
        {quiz.in_progress_attempt_id ? (
          <Button
            variant="primary"
            className="stu-btn-navy"
            onClick={handleStartOrResume}
            loading={starting}
            data-testid="resume-quiz-button"
          >
            {quiz.remaining_seconds != null
              ? `Resume (${formatSeconds(quiz.remaining_seconds)} left)`
              : 'Resume'}
          </Button>
        ) : quiz.can_attempt ? (
          <Button
            variant="primary"
            className="stu-btn-navy"
            onClick={onStartButtonClick}
            loading={starting}
            disabled={isStartDisabled}
            data-testid="start-quiz-button"
          >
            Start
          </Button>
        ) : (
          <div className="core-type--small core-text--muted" data-testid="cannot-attempt-message">
            {quiz.attempt_message || 'You cannot take this assessment at this time.'}
          </div>
        )}
      </div>

      {/* Timed Assessment Confirm Dialog */}
      <Modal
        isOpen={showTimedConfirm}
        onClose={() => setShowTimedConfirm(false)}
        title="Start timed quiz"
        footer={
          <div className="core-display-flex core-layout--justify-end core-layout--gap-2">
            <Button
              variant="secondary"
              onClick={() => setShowTimedConfirm(false)}
              data-testid="cancel-timed-quiz-button"
            >
              Keep reviewing
            </Button>
            <Button
              variant="primary"
              className="stu-btn-navy"
              onClick={() => {
                setShowTimedConfirm(false);
                handleStartOrResume();
              }}
              loading={starting}
              data-testid="confirm-start-timed-quiz-button"
            >
              Start quiz
            </Button>
          </div>
        }
      >
        <p className="core-type--base core-space--margin-bottom-0" data-testid="timed-confirm-message">
          You have {quiz.duration_minutes} minutes. The clock will not pause.
        </p>
      </Modal>
    </div>
  );
};

export default StudentQuizDetail;
