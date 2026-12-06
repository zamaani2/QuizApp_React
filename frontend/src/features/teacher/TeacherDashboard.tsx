import { AppIcon } from '../../components/common/AppIcon';
import React, { useEffect, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { fetchTeacherDashboard } from '../../api/teacher';
import type { TeacherDashboardData } from '../../types';
import { Alert } from '../../components/common/Alert';
import { Button } from '../../components/common/Button';
import { Badge } from '../../components/common/Badge';
import { Card, CardHeader, CardTitle, CardContent } from '../../components/common/Card';
import { StatCard } from '../../components/common/StatCard';
import { EmptyState } from '../../components/common/EmptyState';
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
      <header className="core-display-flex core-layout--wrap core-layout--justify-between core-layout--align-center core-space--margin-bottom-4 core-layout--gap-3">
        <div>
          <h1 className="core-type--heading-3 core-type--weight-bold core-text--dark core-space--margin-bottom-1">
            {data?.teacher_name ? `${data.teacher_name} — Home` : 'Home'}
          </h1>
          <p className="core-text--muted core-space--margin-bottom-0">
            Assessment management, grading queue, and student performance metrics
          </p>
        </div>
        <div className="core-display-flex core-layout--gap-2">
          <Button variant="secondary" size="sm" onClick={loadDashboard} disabled={loading}>
            <AppIcon name="rotateClockwise" className="size-4" aria-hidden="true" />
            <span>Refresh</span>
          </Button>
        </div>
      </header>

      {error && (
        <Alert variant="danger" dismissible onDismiss={() => setError(null)}>
          {error}
        </Alert>
      )}

      {loading && !data && (
        <span className="core-visually-hidden" role="status">
          Loading teacher dashboard
        </span>
      )}

      {!data ? (
        loading ? (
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
          <EmptyState
            title="Teacher dashboard unavailable"
            description="Dashboard data could not be loaded. Try again to see your teaching overview."
            action={
              <Button variant="primary" onClick={loadDashboard}>
                Retry
              </Button>
            }
            className="teacher-dashboard__unavailable"
          />
        )
      ) : (
        <>
          {/* Quick Shortcuts Row */}
          <nav className="teacher-shortcuts" aria-label="Quick teaching shortcuts">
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
          </nav>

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
              <StatCard
                label="My Quizzes"
                value={data?.total_quizzes ?? 0}
                icon={
                  <span className="core-badge core-surface--primary-subtle core-text--primary core-space--padding-2 rounded-xl">
                    <AppIcon name="badgeHelp" className="core-type--size-4" />
                  </span>
                }
                className="teacher-stat-card teacher-stat-card--primary"
                description={
                  <div className="teacher-stat-card__details">
                    <span className="teacher-stat-card__sub">{data?.published_quizzes ?? 0} published · {data?.draft_quizzes ?? 0} draft</span>
                    <div className="core-space--margin-top-2">
                      <Link to="/teacher/quizzes" className="teacher-stat-card__link">
                        View All Quizzes &rarr;
                      </Link>
                    </div>
                  </div>
                }
              />
            </div>

            <div className="core-grid__span-12 core-grid__span-sm-6 core-grid__span-xl-3">
              <StatCard
                label="Student Attempts"
                value={data?.completed_attempts_count ?? 0}
                icon={
                  <span className="core-badge core-surface--success-subtle core-text--success core-space--padding-2 rounded-xl">
                    <AppIcon name="clipboardCheck" className="core-type--size-4" />
                  </span>
                }
                className="teacher-stat-card teacher-stat-card--success"
                description={
                  <div className="teacher-stat-card__details">
                    <span className="teacher-stat-card__sub">{data?.total_attempts ?? 0} total submissions</span>
                    <div className="core-space--margin-top-2">
                      <Link to="/teacher/results" className="teacher-stat-card__link core-text--success">
                        View Results &rarr;
                      </Link>
                    </div>
                  </div>
                }
              />
            </div>

            <div className="core-grid__span-12 core-grid__span-sm-6 core-grid__span-xl-3">
              <StatCard
                label="Needs Grading"
                value={data?.quizzes_needing_grading_count ?? 0}
                icon={
                  <span className="core-badge core-surface--warning-subtle core-text--warning core-space--padding-2 rounded-xl">
                    <AppIcon name="squarePen" className="core-type--size-4" />
                  </span>
                }
                className="teacher-stat-card teacher-stat-card--warning"
                description={
                  <div className="teacher-stat-card__details">
                    <span className="teacher-stat-card__sub">Quizzes waiting for manual essay grading</span>
                    <div className="core-space--margin-top-2">
                      <Link to="/teacher/grading" className="teacher-stat-card__link core-text--warning">
                        Open Grading Queue &rarr;
                      </Link>
                    </div>
                  </div>
                }
              />
            </div>

            <div className="core-grid__span-12 core-grid__span-sm-6 core-grid__span-xl-3">
              <StatCard
                label="Average Score"
                value={data?.avg_score ? `${data.avg_score}%` : '0%'}
                icon={
                  <span className="core-badge core-surface--info-subtle core-text--info core-space--padding-2 rounded-xl">
                    <AppIcon name="chartUp" className="core-type--size-4" />
                  </span>
                }
                className="teacher-stat-card teacher-stat-card--info"
                description={
                  <div className="teacher-stat-card__details">
                    <span className="teacher-stat-card__sub">Across all completed student attempts</span>
                    <div className="core-space--margin-top-2">
                      <Link to="/teacher/results" className="teacher-stat-card__link core-text--info">
                        Analytics Breakdown &rarr;
                      </Link>
                    </div>
                  </div>
                }
              />
            </div>
          </div>

          {/* Quick Action Navigation */}
          <Card className="teacher-tools-card core-space--margin-bottom-4">
            <CardHeader className="core-border--bottom">
              <CardTitle className="core-type--heading-5 core-type--weight-bold core-text--dark">
                Teacher Assessment Tools
              </CardTitle>
            </CardHeader>
            <CardContent className="core-space--padding-4">
              <div className="core-grid core-grid--gap-3">
                <div className="core-grid__span-12 core-grid__span-md-4">
                  <div className="teacher-tool-tile">
                    <div>
                      <div className="teacher-tool-tile__icon">
                        <AppIcon name="badgeHelp" aria-hidden="true" />
                      </div>
                      <h4 className="teacher-tool-tile__title">Quizzes</h4>
                      <p className="teacher-tool-tile__desc">
                        Review published and draft assessments, manage questions, and preview layouts.
                      </p>
                    </div>
                    <Link to="/teacher/quizzes" className="core-button core-button--sm core-button--primary">
                      Open Quizzes
                    </Link>
                  </div>
                </div>
                <div className="core-grid__span-12 core-grid__span-md-4">
                  <div className="teacher-tool-tile">
                    <div>
                      <div className="teacher-tool-tile__icon">
                        <AppIcon name="squarePen" aria-hidden="true" />
                      </div>
                      <h4 className="teacher-tool-tile__title">Manual Grading Queue</h4>
                      <p className="teacher-tool-tile__desc">
                        Evaluate student essay responses, assign marks, and provide constructive feedback.
                      </p>
                    </div>
                    <Link to="/teacher/grading" className="core-button core-button--sm core-button--warning">
                      Open Grading Queue
                    </Link>
                  </div>
                </div>
                <div className="core-grid__span-12 core-grid__span-md-4">
                  <div className="teacher-tool-tile">
                    <div>
                      <div className="teacher-tool-tile__icon">
                        <AppIcon name="chartColumn" aria-hidden="true" />
                      </div>
                      <h4 className="teacher-tool-tile__title">Results & Performance</h4>
                      <p className="teacher-tool-tile__desc">
                        Analyze class pass rates, individual scores, and submission history.
                      </p>
                    </div>
                    <Link to="/teacher/results" className="core-button core-button--sm core-button--success">
                      View Results
                    </Link>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Performance & Status Analytics (where real data exists) */}
          {((data?.recent_attempts && data.recent_attempts.length > 0) || (data?.total_quizzes ?? 0) > 0) && (
            <div className="core-grid core-grid--gap-4 core-space--margin-bottom-4">
              {data?.recent_attempts && data.recent_attempts.length > 0 && (
                <div className={`core-grid__span-12 ${data.total_quizzes > 0 ? 'core-grid__span-lg-7' : ''}`}>
                  <Card className="teacher-chart-card">
                    <CardHeader className="teacher-chart-card__header">
                      <CardTitle className="teacher-chart-card__title">Recent Student Performance</CardTitle>
                      <Link to="/teacher/results" className="core-type--small core-text--primary core-type--weight-semibold core-text--decoration-none">
                        All analytics &rarr;
                      </Link>
                    </CardHeader>
                    <CardContent className="core-space--padding-0">
                      {data.recent_attempts.slice(0, 4).map((att) => {
                        const pct = Math.min(100, Math.max(0, Math.round(att.percentage)));
                        const isGood = pct >= 70;
                        const isMid = pct >= 50 && pct < 70;
                        const barColor = isGood ? 'var(--qa-success, #10b981)' : isMid ? 'var(--qa-sky, #0284c7)' : 'var(--qa-danger, #ef4444)';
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
                              <Badge variant={isGood ? 'success' : isMid ? 'info' : 'danger'}>
                                {pct}%
                              </Badge>
                            </div>
                          </div>
                        );
                      })}
                    </CardContent>
                  </Card>
                </div>
              )}

              {data && data.total_quizzes > 0 && (
                <div className={`core-grid__span-12 ${data.recent_attempts && data.recent_attempts.length > 0 ? 'core-grid__span-lg-5' : ''}`}>
                  <Card className="teacher-chart-card">
                    <CardHeader className="teacher-chart-card__header">
                      <CardTitle className="teacher-chart-card__title">Quiz Status Breakdown</CardTitle>
                      <span className="core-type--small core-text--muted">{data.total_quizzes} total</span>
                    </CardHeader>
                    <CardContent>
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
                          <span className="teacher-dist-dot" style={{ backgroundColor: 'var(--qa-success, #10b981)' }} />
                          <span>Published ({data.published_quizzes})</span>
                        </div>
                        <div className="teacher-dist-legend-item">
                          <span className="teacher-dist-dot" style={{ backgroundColor: 'var(--qa-warning, #f59e0b)' }} />
                          <span>Draft ({data.draft_quizzes})</span>
                        </div>
                        {data.archived_quizzes > 0 && (
                          <div className="teacher-dist-legend-item">
                            <span className="teacher-dist-dot" style={{ backgroundColor: 'var(--qa-text-muted, #94a3b8)' }} />
                            <span>Archived ({data.archived_quizzes})</span>
                          </div>
                        )}
                      </div>
                    </CardContent>
                  </Card>
                </div>
              )}
            </div>
          )}

          {/* Recent Quizzes & Recent Attempts Grid */}
          <div className="core-grid core-grid--gap-4 core-space--margin-bottom-4">
            <div className="core-grid__span-12 core-grid__span-lg-6">
              <Card className="teacher-list-card core-size--height-full">
                <CardHeader className="core-display-flex core-layout--justify-between core-layout--align-center core-border--bottom">
                  <CardTitle className="core-type--heading-5 core-type--weight-bold core-text--dark">
                    Recent Quizzes
                  </CardTitle>
                  <Link to="/teacher/quizzes" className="core-type--small core-text--primary core-type--weight-semibold core-text--decoration-none">
                    View all &rarr;
                  </Link>
                </CardHeader>
                <CardContent className="core-space--padding-0">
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
                          <Badge
                            variant={
                              quiz.status === 'published'
                                ? 'success'
                                : quiz.status === 'draft'
                                ? 'warning'
                                : 'secondary'
                            }
                            className="capitalize"
                          >
                            {quiz.status}
                          </Badge>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <EmptyState
                      title="No quizzes created yet."
                      description="Create your first assessment to begin evaluating student performance."
                      action={
                        <Link to="/teacher/quizzes/new" className="core-button core-button--primary core-button--sm">
                          + Create Quiz
                        </Link>
                      }
                      className="py-6"
                    />
                  )}
                </CardContent>
              </Card>
            </div>

            <div className="core-grid__span-12 core-grid__span-lg-6">
              <Card className="teacher-list-card core-size--height-full">
                <CardHeader className="core-display-flex core-layout--justify-between core-layout--align-center core-border--bottom">
                  <CardTitle className="core-type--heading-5 core-type--weight-bold core-text--dark">
                    Recent Submissions
                  </CardTitle>
                  <Link to="/teacher/results" className="core-type--small core-text--primary core-type--weight-semibold core-text--decoration-none">
                    View all &rarr;
                  </Link>
                </CardHeader>
                <CardContent className="core-space--padding-0">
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
                          <div className="core-text--end core-display-flex core-layout--column core-layout--align-end core-layout--gap-1">
                            <span className="teacher-score-chip">
                              {att.score}/{att.total_marks} ({att.percentage}%)
                            </span>
                            <Badge variant={att.is_graded ? 'success' : 'warning'}>
                              {att.is_graded ? 'Graded' : 'Needs Review'}
                            </Badge>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <EmptyState
                      title="No student attempts recorded yet."
                      description="Submissions will appear here once students begin taking published assessments."
                      className="py-6"
                    />
                  )}
                </CardContent>
              </Card>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
