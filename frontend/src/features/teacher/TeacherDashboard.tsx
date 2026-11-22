import { AppIcon } from '../../components/common/AppIcon';
import React, { useEffect, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { fetchTeacherDashboard } from '../../api/teacher';
import type { TeacherDashboardData } from '../../types';
import { Alert } from '../../components/common/Alert';
import { Button } from '../../components/common/Button';
import { MetricCardSkeleton, DashboardPanelSkeleton } from '../../components/common/Skeleton';
import './teacher.css';

export const TeacherDashboard: React.FC = () => {
  const [data, setData] = useState<TeacherDashboardData | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetchTeacherDashboard();
      setData(response);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load teacher dashboard.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  return (
    <div className="core-container core-space--padding-y-4 teacher-dashboard" data-testid="teacher-dashboard">
      <div className="core-display-flex core-layout--wrap core-layout--justify-between core-layout--align-center core-space--margin-bottom-4 core-layout--gap-3">
        <div>
          <h2 className="core-type--heading-3 core-type--weight-bold core-text--dark core-space--margin-bottom-1">
            {data?.teacher_name ? `${data.teacher_name} — Home` : 'Home'}
          </h2>
          <p className="core-text--muted core-space--margin-bottom-0">
            Assessment management, grading queue, and student performance metrics
          </p>
        </div>
        <div className="core-display-flex core-layout--gap-2">
          <Button variant="secondary" size="sm" onClick={loadDashboard} disabled={loading}>
            Refresh
          </Button>
        </div>
      </div>

      {error && (
        <Alert variant="danger" dismissible onDismiss={() => setError(null)}>
          {error}
        </Alert>
      )}

      {loading && !data ? (
        <div className="teacher-dashboard__loading" aria-busy="true">
          <div className="teacher-stats-grid">
            <MetricCardSkeleton />
            <MetricCardSkeleton />
            <MetricCardSkeleton />
            <MetricCardSkeleton />
          </div>
          <div className="teacher-panels-grid core-space--margin-top-4">
            <DashboardPanelSkeleton rows={3} />
            <DashboardPanelSkeleton rows={3} />
          </div>
        </div>
      ) : (
        <>
          {/* Quick Shortcuts Row */}
          <div className="teacher-shortcuts" aria-label="Quick teaching shortcuts">
            <Link to="/teacher/quizzes" className="teacher-shortcut-btn">
              <AppIcon name="badgeHelp" aria-hidden="true" /> Quizzes
            </Link>
            <Link to="/teacher/quizzes/new" className="teacher-shortcut-btn teacher-shortcut-btn--primary">
              <AppIcon name="circlePlus" aria-hidden="true" /> Create Quiz
            </Link>
            <Link to="/teacher/grading" className="teacher-shortcut-btn">
              <AppIcon name="squarePen" aria-hidden="true" /> Grading Queue
            </Link>
            <Link to="/teacher/results" className="teacher-shortcut-btn">
              <AppIcon name="chartColumn" aria-hidden="true" /> Results & Reports
            </Link>
          </div>

          {/* Primary Action Card */}
          <div className="teacher-hero-card">
            <div className="core-display-flex core-layout--wrap core-layout--justify-between core-layout--align-center core-layout--gap-3">
              <div>
                <span className="teacher-hero-badge">Teaching workspace</span>
                <h3 className="teacher-hero-title">Assessment Builder & Evaluation</h3>
                <p className="teacher-hero-desc">
                  Create customized quizzes, build questions with multiple answer formats, and evaluate student submissions in real time.
                </p>
              </div>
              <div className="teacher-hero-actions">
                <Link to="/teacher/quizzes/new" className="teacher-hero-btn teacher-hero-btn--white">
                  New Quiz &rarr;
                </Link>
                <Link to="/teacher/grading" className="teacher-hero-btn teacher-hero-btn--ghost">
                  Open Grading
                </Link>
              </div>
            </div>
          </div>

          {/* Key Metric Cards */}
          <div className="core-grid core-grid--gap-4 core-space--margin-bottom-4">
            <div className="core-grid__span-12 core-grid__span-sm-6 core-grid__span-xl-3">
              <div className="teacher-stat-card teacher-stat-card--primary">
                <div className="core-card__body">
                  <div className="core-display-flex core-layout--justify-between core-layout--align-start">
                    <div>
                      <div className="teacher-stat-card__label">My Quizzes</div>
                      <div className="teacher-stat-card__val">
                        {data?.total_quizzes ?? 0}
                      </div>
                      <small className="teacher-stat-card__sub">
                        {data?.published_quizzes ?? 0} published · {data?.draft_quizzes ?? 0} draft
                      </small>
                    </div>
                    <span className="core-badge core-surface--primary-subtle core-text--primary core-space--padding-2">
                      <AppIcon name="badgeHelp" className="core-type--size-4" />
                    </span>
                  </div>
                  <div className="core-space--margin-top-3">
                    <Link to="/teacher/quizzes" className="core-type--small core-text--decoration-none core-type--weight-semibold">
                      View All Quizzes &rarr;
                    </Link>
                  </div>
                </div>
              </div>
            </div>

            <div className="core-grid__span-12 core-grid__span-sm-6 core-grid__span-xl-3">
              <div className="teacher-stat-card teacher-stat-card--success">
                <div className="core-card__body">
                  <div className="core-display-flex core-layout--justify-between core-layout--align-start">
                    <div>
                      <div className="teacher-stat-card__label">Student Attempts</div>
                      <div className="teacher-stat-card__val">
                        {data?.completed_attempts_count ?? 0}
                      </div>
                      <small className="teacher-stat-card__sub">
                        {data?.total_attempts ?? 0} total submissions
                      </small>
                    </div>
                    <span className="core-badge core-surface--success-subtle core-text--success core-space--padding-2">
                      <AppIcon name="clipboardCheck" className="core-type--size-4" />
                    </span>
                  </div>
                  <div className="core-space--margin-top-3">
                    <Link to="/teacher/results" className="core-type--small core-text--decoration-none core-type--weight-semibold core-text--success">
                      View Results &rarr;
                    </Link>
                  </div>
                </div>
              </div>
            </div>

            <div className="core-grid__span-12 core-grid__span-sm-6 core-grid__span-xl-3">
              <div className="teacher-stat-card teacher-stat-card--warning">
                <div className="core-card__body">
                  <div className="core-display-flex core-layout--justify-between core-layout--align-start">
                    <div>
                      <div className="teacher-stat-card__label">Needs Grading</div>
                      <div className="teacher-stat-card__val">
                        {data?.quizzes_needing_grading_count ?? 0}
                      </div>
                      <small className="teacher-stat-card__sub">
                        Quizzes waiting for manual essay grading
                      </small>
                    </div>
                    <span className="core-badge core-surface--warning-subtle core-text--warning core-space--padding-2">
                      <AppIcon name="squarePen" className="core-type--size-4" />
                    </span>
                  </div>
                  <div className="core-space--margin-top-3">
                    <Link to="/teacher/grading" className="core-type--small core-text--decoration-none core-type--weight-semibold core-text--warning">
                      Open Grading Queue &rarr;
                    </Link>
                  </div>
                </div>
              </div>
            </div>

            <div className="core-grid__span-12 core-grid__span-sm-6 core-grid__span-xl-3">
              <div className="teacher-stat-card teacher-stat-card--info">
                <div className="core-card__body">
                  <div className="core-display-flex core-layout--justify-between core-layout--align-start">
                    <div>
                      <div className="teacher-stat-card__label">Average Score</div>
                      <div className="teacher-stat-card__val">
                        {data?.avg_score ? `${data.avg_score}%` : '0%'}
                      </div>
                      <small className="teacher-stat-card__sub">
                        Across all completed student attempts
                      </small>
                    </div>
                    <span className="core-badge core-surface--info-subtle core-text--info core-space--padding-2">
                      <AppIcon name="chartUp" className="core-type--size-4" />
                    </span>
                  </div>
                  <div className="core-space--margin-top-3">
                    <Link to="/teacher/results" className="core-type--small core-text--decoration-none core-type--weight-semibold core-text--info">
                      Analytics Breakdown &rarr;
                    </Link>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Quick Action Navigation */}
          <div className="core-card core-shadow--sm core-border--none core-space--margin-bottom-4">
            <div className="core-card__header core-surface--white core-border--bottom core-space--padding-y-3">
              <h5 className="core-space--margin-bottom-0 core-type--weight-bold core-text--dark">Teacher Assessment Tools</h5>
            </div>
            <div className="core-card__body">
              <div className="core-grid core-grid--gap-3">
                <div className="core-grid__span-12 core-grid__span-md-4">
                  <div className="core-space--padding-3 core-border core-radius core-surface--light core-size--height-full core-display-flex core-layout--column core-layout--justify-between">
                    <div>
                      <h6 className="core-type--weight-bold core-space--margin-bottom-1">Quizzes</h6>
                      <p className="core-type--small core-text--muted core-space--margin-bottom-3">
                        Review published and draft assessments, manage questions, and preview layouts.
                      </p>
                    </div>
                    <Link to="/teacher/quizzes" className="core-button core-button--sm core-button--primary core-layout--self-start">
                      Open Quizzes
                    </Link>
                  </div>
                </div>
                <div className="core-grid__span-12 core-grid__span-md-4">
                  <div className="core-space--padding-3 core-border core-radius core-surface--light core-size--height-full core-display-flex core-layout--column core-layout--justify-between">
                    <div>
                      <h6 className="core-type--weight-bold core-space--margin-bottom-1">Manual Grading Queue</h6>
                      <p className="core-type--small core-text--muted core-space--margin-bottom-3">
                        Evaluate student essay responses, assign marks, and provide constructive feedback.
                      </p>
                    </div>
                    <Link to="/teacher/grading" className="core-button core-button--sm core-button--warning core-layout--self-start">
                      Open Grading Queue
                    </Link>
                  </div>
                </div>
                <div className="core-grid__span-12 core-grid__span-md-4">
                  <div className="core-space--padding-3 core-border core-radius core-surface--light core-size--height-full core-display-flex core-layout--column core-layout--justify-between">
                    <div>
                      <h6 className="core-type--weight-bold core-space--margin-bottom-1">Results & Performance</h6>
                      <p className="core-type--small core-text--muted core-space--margin-bottom-3">
                        Analyze class pass rates, individual scores, and submission history.
                      </p>
                    </div>
                    <Link to="/teacher/results" className="core-button core-button--sm core-button--success core-layout--self-start">
                      View Results
                    </Link>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Performance & Status Analytics (where real data exists) */}
          {((data?.recent_attempts && data.recent_attempts.length > 0) || (data?.total_quizzes ?? 0) > 0) && (
            <div className="core-grid core-grid--gap-4 core-space--margin-bottom-4">
              {data?.recent_attempts && data.recent_attempts.length > 0 && (
                <div className={`core-grid__span-12 ${data.total_quizzes > 0 ? 'core-grid__span-lg-7' : ''}`}>
                  <div className="teacher-chart-card">
                    <div className="teacher-chart-card__header">
                      <h4 className="teacher-chart-card__title">Recent Student Performance</h4>
                      <Link to="/teacher/results" className="core-type--small core-text--decoration-none">
                        All analytics &rarr;
                      </Link>
                    </div>
                    <div>
                      {data.recent_attempts.slice(0, 4).map((att) => {
                        const pct = Math.min(100, Math.max(0, Math.round(att.percentage)));
                        const isGood = pct >= 70;
                        const isMid = pct >= 50 && pct < 70;
                        const barColor = isGood ? '#10b981' : isMid ? '#0284c7' : '#ef4444';
                        return (
                          <div key={att.id} className="teacher-perf-item">
                            <div>
                              <div className="teacher-perf-name">Student: {att.student_name}</div>
                              <div className="teacher-perf-sub">Assessment: {att.quiz_title}</div>
                            </div>
                            <div
                              className="teacher-perf-track"
                              role="progressbar"
                              aria-label={`${att.student_name} score`}
                              aria-valuemin={0}
                              aria-valuemax={100}
                              aria-valuenow={pct}
                            >
                              <div
                                className="teacher-perf-bar"
                                style={{
                                  width: `${pct}%`,
                                  backgroundColor: barColor,
                                }}
                              />
                            </div>
                            <div>
                              <span
                                className="teacher-perf-badge"
                                style={{
                                  backgroundColor: isGood ? '#ecfdf5' : isMid ? '#f0f9ff' : '#fef2f2',
                                  color: isGood ? '#166534' : isMid ? '#0369a1' : '#991b1b',
                                  border: `1px solid ${isGood ? '#86efac' : isMid ? '#bae6fd' : '#fecaca'}`,
                                }}
                              >
                                {pct}%
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}

              {data && data.total_quizzes > 0 && (
                <div className={`core-grid__span-12 ${data.recent_attempts && data.recent_attempts.length > 0 ? 'core-grid__span-lg-5' : ''}`}>
                  <div className="teacher-chart-card">
                    <div className="teacher-chart-card__header">
                      <h4 className="teacher-chart-card__title">Quiz Status Breakdown</h4>
                      <span className="core-type--small core-text--muted">{data.total_quizzes} total</span>
                    </div>
                    <div>
                      <div
                        className="teacher-dist-bar"
                        role="img"
                        aria-label={`${data.published_quizzes} published, ${data.draft_quizzes} draft, ${data.archived_quizzes} archived quizzes`}
                      >
                        <div
                          className="teacher-dist-segment teacher-dist-segment--published"
                          style={{ width: `${(data.published_quizzes / data.total_quizzes) * 100}%` }}
                          title={`Published: ${data.published_quizzes}`}
                        />
                        <div
                          className="teacher-dist-segment teacher-dist-segment--draft"
                          style={{ width: `${(data.draft_quizzes / data.total_quizzes) * 100}%` }}
                          title={`Draft: ${data.draft_quizzes}`}
                        />
                        <div
                          className="teacher-dist-segment teacher-dist-segment--archived"
                          style={{ width: `${(data.archived_quizzes / data.total_quizzes) * 100}%` }}
                          title={`Archived: ${data.archived_quizzes}`}
                        />
                      </div>
                      <div className="teacher-dist-legend">
                        <div className="teacher-dist-legend-item">
                          <span className="teacher-dist-dot" style={{ backgroundColor: '#10b981' }} />
                          <span>Published ({data.published_quizzes})</span>
                        </div>
                        <div className="teacher-dist-legend-item">
                          <span className="teacher-dist-dot" style={{ backgroundColor: '#f59e0b' }} />
                          <span>Draft ({data.draft_quizzes})</span>
                        </div>
                        {data.archived_quizzes > 0 && (
                          <div className="teacher-dist-legend-item">
                            <span className="teacher-dist-dot" style={{ backgroundColor: '#94a3b8' }} />
                            <span>Archived ({data.archived_quizzes})</span>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Recent Quizzes & Recent Attempts Grid */}
          <div className="core-grid core-grid--gap-4 core-space--margin-bottom-4">
            <div className="core-grid__span-12 core-grid__span-lg-6">
              <div className="core-card core-shadow--sm core-border--none core-size--height-full teacher-list-card">
                <div className="core-card__header core-surface--white core-border--bottom core-space--padding-y-3 core-display-flex core-layout--justify-between core-layout--align-center">
                  <h6 className="core-space--margin-bottom-0 core-type--weight-bold core-text--dark">Recent Quizzes</h6>
                  <Link to="/teacher/quizzes" className="core-type--small core-text--decoration-none">
                    View all &rarr;
                  </Link>
                </div>
                <div className="core-card__body core-space--padding-0">
                  {data?.recent_quizzes && data.recent_quizzes.length > 0 ? (
                    <div className="core-list core-list--flush">
                      {data.recent_quizzes.map((quiz) => (
                        <div key={quiz.id} className="core-list__item core-display-flex core-layout--justify-between core-layout--align-center core-space--padding-3">
                          <div>
                            <Link to={`/teacher/quizzes/${quiz.id}`} className="core-type--weight-bold core-text--dark core-text--decoration-none">
                              {quiz.title}
                            </Link>
                            <div className="core-type--small core-text--muted core-space--margin-top-1">
                              {quiz.subject_name} · {quiz.total_questions} questions · {quiz.total_marks} marks
                            </div>
                          </div>
                          <span
                            className={`core-badge teacher-status-badge teacher-status-badge--${quiz.status} ${
                              quiz.status === 'published'
                                ? 'core-surface--success'
                                : quiz.status === 'draft'
                                ? 'core-surface--warning core-text--dark'
                                : 'core-surface--secondary'
                            }`}
                          >
                            {quiz.status}
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="core-space--padding-4 core-text--center core-text--muted core-type--small">No quizzes created yet.</div>
                  )}
                </div>
              </div>
            </div>

            <div className="core-grid__span-12 core-grid__span-lg-6">
              <div className="core-card core-shadow--sm core-border--none core-size--height-full teacher-list-card">
                <div className="core-card__header core-surface--white core-border--bottom core-space--padding-y-3 core-display-flex core-layout--justify-between core-layout--align-center">
                  <h6 className="core-space--margin-bottom-0 core-type--weight-bold core-text--dark">Recent Submissions</h6>
                  <Link to="/teacher/results" className="core-type--small core-text--decoration-none">
                    View all &rarr;
                  </Link>
                </div>
                <div className="core-card__body core-space--padding-0">
                  {data?.recent_attempts && data.recent_attempts.length > 0 ? (
                    <div className="core-list core-list--flush">
                      {data.recent_attempts.map((att) => (
                        <div key={att.id} className="core-list__item core-display-flex core-layout--justify-between core-layout--align-center core-space--padding-3">
                          <div>
                            <div className="core-type--weight-semibold core-text--dark">{att.student_name}</div>
                            <div className="core-type--small core-text--muted core-space--margin-top-1">
                              {att.quiz_title} · {att.admission_number}
                            </div>
                          </div>
                          <div className="core-text--end">
                            <span className="core-badge teacher-score-chip">
                              {att.score}/{att.total_marks} ({att.percentage}%)
                            </span>
                            <div>
                              <small className={`teacher-status-badge teacher-status-badge--${att.is_graded ? 'complete' : 'pending'}`}>
                                {att.is_graded ? 'Graded' : 'Needs Review'}
                              </small>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="core-space--padding-4 core-text--center core-text--muted core-type--small">No student attempts recorded yet.</div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
