import { AppIcon } from '../../components/common/AppIcon';
import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { studentApi } from '../../api/student';
import type { StudentProfileData } from '../../types/student';
import { Badge } from '../../components/common/Badge';
import { Alert } from '../../components/common/Alert';
import { Button } from '../../components/common/Button';
import { Card } from '../../components/common/Card';
import { EmptyState } from '../../components/common/EmptyState';
import { DashboardPanelSkeleton, MetricCardSkeleton } from '../../components/common/Skeleton';
import { StatCard } from '../../components/common/StatCard';
import './student.css';

export const StudentProgressView: React.FC = () => {
  const [data, setData] = useState<StudentProfileData | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const loadProgress = async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await studentApi.getStudentProfile();
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load progress records.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadProgress();
  }, []);

  if (loading) {
    return (
      <div data-testid="student-progress-loading" aria-busy="true" role="status" aria-label="Loading academic progress">
        <span className="core-visually-hidden">Loading your academic progress...</span>
        <div className="stu-stats-grid">
          <MetricCardSkeleton />
          <MetricCardSkeleton />
          <MetricCardSkeleton />
        </div>
        <DashboardPanelSkeleton rows={3} />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div data-testid="student-progress-error">
        <Alert variant="danger" dismissible={false}>
          <h2 className="text-base font-semibold">Unable to load progress</h2>
          <p className="core-space--margin-bottom-2">{error || 'An unexpected error occurred.'}</p>
          <Button variant="outline-danger" size="sm" onClick={loadProgress}>
            Retry
          </Button>
        </Alert>
      </div>
    );
  }

  const { stats, personal, academic } = data;

  return (
    <div data-testid="student-progress" className="stu-progress-view">
      {/* Welcome & Section Heading */}
      <div className="stu-welcome">
        <div className="stu-welcome__heading-row">
          <h1 className="stu-welcome__name">Learning Progress</h1>
          <span className="stu-welcome__role-badge">
            <AppIcon name="graduationCap" aria-hidden="true" /> {academic.current_class?.name || 'Academic Record'}
          </span>
        </div>
        <div className="stu-welcome__subtitle">
          {personal.full_name} • {personal.admission_number} {academic.school_name ? `• ${academic.school_name}` : ''}
        </div>
      </div>

      {/* Primary Overview Cards */}
      <div className="stu-stats-grid">
        <StatCard label="Quizzes Completed" value={stats.total_completed} className="h-full p-3 text-center" />
        <StatCard label="Pass Rate" value={`${stats.pass_rate}%`} className="h-full p-3 text-center" />
        <StatCard label="Average Score" value={`${stats.avg_score}%`} className="h-full p-3 text-center" />
      </div>

      {/* Prominent Progress CTA */}
      <Card className="stu-cta-card">
        <div className="stu-cta-card__top">
          <div className="stu-cta-card__icon-box">
            <AppIcon name="trophy" aria-hidden="true" />
          </div>
          <div className="stu-cta-card__info">
            <div className="stu-cta-card__eyebrow">ACADEMIC EXCELLENCE</div>
            <h2 className="stu-cta-card__title">Personal Best: {stats.best_score}%</h2>
            <p className="stu-cta-card__desc">
              You have passed {stats.passed_count} of {stats.total_completed} completed assessments. Keep practising to improve your scores.
            </p>
          </div>
        </div>
        <Button asChild variant="primary" size="sm">
          <Link to="/student/quizzes">Practise More Quizzes →</Link>
        </Button>
      </Card>

      {/* Recent Assessment Milestones */}
      <div className="stu-section-head">
        <div className="stu-section-head__title-group">
          <h2 className="stu-section-head__title">Recent Milestones</h2>
          <p className="stu-section-head__subtitle">Your most recently completed quizzes and outcomes</p>
        </div>
        <Link to="/student/attempts" className="stu-section-head__link">
          All History →
        </Link>
      </div>

      {stats.recent_activity.length === 0 ? (
        <EmptyState
          title="No milestones yet"
          description="Take your first quiz to see your progress here."
          icon={<AppIcon name="clipboardCheck" className="text-muted-foreground" />}
          className="stu-card core-space--padding-y-4"
        />
      ) : (
        <div className="stu-card-list">
          {stats.recent_activity.map((item) => (
            <div key={item.id} className="stu-result-card">
              <div className="stu-result-card__info">
                <h3 className="stu-result-card__title">{item.quiz_title}</h3>
                <div className="stu-result-card__sub">
                  <Badge variant="primary">{item.subject_name}</Badge>
                  {item.submitted_at && <span>{new Date(item.submitted_at).toLocaleDateString()}</span>}
                </div>
              </div>
              <div className="stu-result-card__score-box">
                <Badge variant={item.is_passed ? 'success' : 'secondary'}>
                  {item.percentage}% ({item.is_passed ? 'Passed' : 'Failed'})
                </Badge>
                <Button asChild variant="link" size="sm">
                  <Link to={`/student/attempts/${item.id}/result`}>Scorecard →</Link>
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default StudentProgressView;
