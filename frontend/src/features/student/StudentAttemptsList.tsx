import { AppIcon } from '../../components/common/AppIcon';
import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { studentApi } from '../../api/student';
import type { StudentAttemptsData } from '../../types/student';
import { Button } from '../../components/common/Button';
import { Alert } from '../../components/common/Alert';
import { Badge } from '../../components/common/Badge';
import { Card } from '../../components/common/Card';
import { AssessmentCardSkeleton } from '../../components/common/Skeleton';
import { EmptyState } from '../../components/common/EmptyState';
import { formatStudentDate } from '../../utils/studentDate';
import './student.css';

type AttemptFilter = 'all' | 'passed' | 'not_yet_passed' | 'in_progress';

const FILTER_TABS: { label: string; value: AttemptFilter }[] = [
  { label: 'All', value: 'all' },
  { label: 'Passed', value: 'passed' },
  { label: 'Not yet passed', value: 'not_yet_passed' },
  { label: 'In progress', value: 'in_progress' },
];

export const StudentAttemptsList: React.FC = () => {
  const [data, setData] = useState<StudentAttemptsData | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<AttemptFilter>('all');

  const loadAttempts = async () => {
    try {
      setLoading(true);
      setError(null);
      // Fetch all attempts and let client filter smoothly for tabs
      const res = await studentApi.getStudentAttempts();
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to fetch results.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAttempts();
  }, []);

  if (loading) {
    return (
      <div
        className="stu-card-list"
        data-testid="student-attempts-loading"
        aria-busy="true"
        role="status"
        aria-label="Loading results"
      >
        <AssessmentCardSkeleton />
        <AssessmentCardSkeleton />
        <AssessmentCardSkeleton />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div data-testid="student-attempts-error">
        <Alert variant="danger" dismissible={false}>
          <h2 className="text-base font-semibold">Unable to load results</h2>
          <p className="core-space--margin-bottom-2">{error || 'An unexpected error occurred.'}</p>
          <Button variant="outline-danger" size="sm" onClick={loadAttempts}>
            Retry
          </Button>
        </Alert>
      </div>
    );
  }

  // Filter attempts based on selected tab
  const getFilteredAttempts = () => {
    if (!data.attempts) return [];
    if (statusFilter === 'all') return data.attempts;
    if (statusFilter === 'passed') {
      return data.attempts.filter((a) => a.is_submitted && a.results_available && a.is_passed === true);
    }
    if (statusFilter === 'not_yet_passed') {
      return data.attempts.filter((a) => a.is_submitted && a.results_available && a.is_passed === false);
    }
    if (statusFilter === 'in_progress') {
      return data.attempts.filter((a) => !a.is_submitted);
    }
    return data.attempts;
  };

  const filteredAttempts = getFilteredAttempts();

  // Last 5 scores for mini bars (from completed attempts with scores)
  const completedWithScore = data.attempts
    .filter((a) => a.is_submitted && a.percentage != null)
    .slice(0, 5)
    .reverse(); // Chronological for visual progression

  return (
    <div data-testid="student-attempts-list" className="stu-results-page">
      {/* 1. Header (Called 'Results') */}
      <div className="stu-welcome core-space--margin-bottom-4">
        <div className="stu-welcome__heading-row">
          <h1 className="stu-welcome__name" data-testid="results-page-title">
            Results
          </h1>
          <span className="stu-welcome__role-badge">
            <AppIcon name="award" aria-hidden="true" /> {data.completed_attempts_count} completed
          </span>
        </div>
        <p className="stu-welcome__subtitle">
          Track your scores, assessment outcomes, and feedback.
        </p>
      </div>

      {/* 2. Top Progress Strip (completed, average, best) + Last 5 scores mini bars */}
      <div className="stu-progress-strip" data-testid="progress-strip">
        <div className="stu-progress-strip__stats">
          <div className="stu-progress-stat" data-testid="stat-completed">
            <div className="stu-progress-stat__val">{data.completed_attempts_count}</div>
            <div className="stu-progress-stat__label">Completed</div>
          </div>
          <div className="stu-progress-stat" data-testid="stat-average">
            <div className="stu-progress-stat__val">{data.avg_percentage}%</div>
            <div className="stu-progress-stat__label">Average</div>
          </div>
          <div className="stu-progress-stat" data-testid="stat-best">
            <div className="stu-progress-stat__val">{data.best_percentage}%</div>
            <div className="stu-progress-stat__label">Best</div>
          </div>
        </div>

        {completedWithScore.length > 0 && (
          <div className="stu-mini-bars-wrapper" data-testid="mini-bars-section">
            <div className="core-type--small core-text--muted core-type--weight-bold stu-eyebrow-text">
              Recent scores
            </div>
            <div className="stu-mini-bars-row" aria-label="Recent score trends">
              {completedWithScore.map((att, idx) => {
                const pct = att.percentage ?? 0;
                return (
                  <div key={att.id || idx} className="stu-mini-bar-item" title={`${att.quiz_title}: ${pct}%`}>
                    <div className="stu-mini-bar-track">
                      <div
                        className={`stu-mini-bar-fill ${att.is_passed ? 'stu-mini-bar-fill--passed' : 'stu-mini-bar-fill--not-passed'}`}
                        style={{ height: `${Math.max(12, Math.min(100, pct))}%` }}
                        role="progressbar"
                        aria-valuenow={pct}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-label={`Score ${pct}%`}
                      />
                    </div>
                    <span className="stu-mini-bar-text" data-testid={`mini-bar-text-${idx}`}>{pct}%</span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* 3. Filters: All, Passed, Not yet passed, In progress */}
      <div className="stu-segmented-control" role="group" aria-label="Result status filters" data-testid="results-filter-pills">
        {FILTER_TABS.map((tab) => (
          <button
            key={tab.value}
            type="button"
            className={`stu-segmented-tab ${statusFilter === tab.value ? 'stu-segmented-tab--active' : ''}`}
            aria-pressed={statusFilter === tab.value}
            onClick={() => setStatusFilter(tab.value)}
            data-testid={`filter-${tab.value}`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* 4. Results List */}
      {filteredAttempts.length === 0 ? (
        <EmptyState
          title="No results found"
          description={
            statusFilter === 'all'
              ? 'You have not attempted any assessments yet.'
              : `No assessments found matching the "${FILTER_TABS.find((t) => t.value === statusFilter)?.label}" filter.`
          }
          icon={<AppIcon name="award" aria-hidden="true" />}
          action={
            <Button asChild variant="primary" size="sm">
              <Link to="/student/quizzes">Explore Quizzes</Link>
            </Button>
          }
          className="stu-card"
        />
      ) : (
        <div className="stu-card-list" data-testid="results-cards-list">
          {filteredAttempts.map((att) => (
            <Card key={att.id} className="stu-quiz-card" data-testid={`result-card-${att.id}`}>
              <div className="stu-quiz-card__header">
                <div>
                  <h2 className="stu-quiz-card__title" data-testid={`result-title-${att.id}`}>{att.quiz_title}</h2>
                  <div className="core-display-flex core-layout--align-center core-layout--gap-2 core-layout--wrap core-space--margin-top-1">
                    <Badge variant="primary">{att.subject_name}</Badge>
                    <span className="core-type--small core-text--muted core-type--weight-semibold">
                      Attempt #{att.attempt_number}
                    </span>
                  </div>
                </div>

                {/* Outcome Badge: Never write 'Failed' or 'Needs improvement'; use 'Not yet passed' */}
                {att.is_submitted && att.results_available ? (
                  <Badge
                    variant={att.is_passed ? 'success' : 'secondary'}
                    data-testid={`result-outcome-${att.id}`}
                  >
                    {att.is_passed ? 'Passed' : 'Not yet passed'}
                  </Badge>
                ) : att.is_submitted ? (
                  <Badge variant="warning">Results pending</Badge>
                ) : (
                  <Badge variant="warning">In progress</Badge>
                )}
              </div>

              {/* Meta information & Pending Message */}
              <div className="stu-quiz-card__single-meta core-space--margin-top-2">
                {att.is_submitted && att.results_available ? (
                  <div className="core-display-flex core-layout--align-center core-layout--gap-2 core-layout--wrap">
                    <span className="core-type--weight-bold" data-testid={`result-score-${att.id}`}>
                      {att.percentage}% ({att.score} / {att.total_marks} marks)
                    </span>
                    {att.submitted_at && (
                      <>
                        <span>•</span>
                        <span>Completed {formatStudentDate(att.submitted_at)}</span>
                      </>
                    )}
                  </div>
                ) : att.is_submitted ? (
                  /* Requirement 5: When results are not yet released */
                  <div className="core-text--muted" data-testid={`result-pending-${att.id}`}>
                    <span>Your teacher will release results after marking</span>
                    {att.submitted_at && (
                      <span> • Submitted {formatStudentDate(att.submitted_at)}</span>
                    )}
                  </div>
                ) : (
                  <div className="core-text--warning">
                    <span>Attempt in progress</span>
                    {att.started_at && <span> • Started {formatStudentDate(att.started_at)}</span>}
                  </div>
                )}
              </div>

              {/* Action Button */}
              <div className="stu-quiz-card__footer">
                {att.is_submitted && att.results_available ? (
                  <Button asChild size="sm" variant="primary" className="w-full">
                    <Link to={`/student/attempts/${att.id}/result`} data-testid={`view-result-btn-${att.id}`}>
                      Review result →
                    </Link>
                  </Button>
                ) : !att.is_submitted ? (
                  <Button asChild size="sm" variant="warning" className="w-full">
                    <Link to={`/student/take/${att.id}`} data-testid={`resume-attempt-btn-${att.id}`}>
                      Resume quiz →
                    </Link>
                  </Button>
                ) : (
                  <Button asChild size="sm" variant="outline-secondary" className="w-full">
                    <Link to={`/student/attempts/${att.id}/result`} data-testid={`view-pending-btn-${att.id}`}>
                      View details →
                    </Link>
                  </Button>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
};

export default StudentAttemptsList;
