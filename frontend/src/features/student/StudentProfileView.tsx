import { AppIcon } from '../../components/common/AppIcon';
import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { studentApi } from '../../api/student';
import type { StudentProfileData } from '../../types/student';
import { Avatar } from '../../components/common/Avatar';
import { Badge } from '../../components/common/Badge';
import { Alert } from '../../components/common/Alert';
import { Button } from '../../components/common/Button';
import { Card } from '../../components/common/Card';
import { EmptyState } from '../../components/common/EmptyState';
import { MetricCardSkeleton, ProfileSummarySkeleton } from '../../components/common/Skeleton';
import { StatCard } from '../../components/common/StatCard';
import './student.css';

export const StudentProfileView: React.FC = () => {
  const [data, setData] = useState<StudentProfileData | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'academic' | 'performance'>('academic');

  const loadProfile = async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await studentApi.getStudentProfile();
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load student profile.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadProfile();
  }, []);

  if (loading) {
    return (
      <div data-testid="student-profile-loading" aria-busy="true" role="status" aria-label="Loading student profile">
        <span className="core-visually-hidden">Loading student profile...</span>
        <ProfileSummarySkeleton />
        <div className="stu-stats-grid">
          <MetricCardSkeleton />
          <MetricCardSkeleton />
          <MetricCardSkeleton />
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div data-testid="student-profile-error">
        <Alert variant="danger" dismissible={false}>
          <h2 className="text-base font-semibold">Unable to load student profile</h2>
          <p className="core-space--margin-bottom-2">{error || 'Profile could not be retrieved.'}</p>
          <Button variant="outline-danger" size="sm" onClick={loadProfile}>
            Retry
          </Button>
        </Alert>
      </div>
    );
  }

  const { personal, academic, enrollments, stats } = data;

  return (
    <div data-testid="student-profile" className="stu-profile-view">
      {/* Promotion Prep Style Profile Card */}
      <div className="stu-welcome">
        <div className="stu-welcome__heading-row">
          <h1 className="stu-welcome__name">Student Profile</h1>
          <span className="stu-welcome__role-badge">
            <AppIcon name="graduationCap" aria-hidden="true" />
            <span>{academic.school_name || 'Academic Record'}</span>
          </span>
        </div>
        <p className="stu-welcome__subtitle">
          Personal contact details, academic enrollments, and assessment history.
        </p>

        {/* Action pills */}
        <div className="stu-shortcuts">
          <Button asChild size="sm" variant="outline-secondary">
            <Link to="/student/quizzes">
              <AppIcon name="bookText" /> Available Quizzes
            </Link>
          </Button>
          <Button asChild size="sm" variant="outline-secondary">
            <Link to="/student/attempts">
              <AppIcon name="award" /> My Attempts
            </Link>
          </Button>
          <Button asChild size="sm" variant="outline-secondary">
            <a href="/?next=%2Fapp%2F">
              <AppIcon name="logOut" /> Switch Session
            </a>
          </Button>
        </div>
      </div>

      {/* Prominent Profile Summary Card (Promotion Prep Style) */}
      <Card className="stu-cta-card">
        <div className="stu-cta-card__top">
          <Avatar
            src={personal.profile_picture_url ?? undefined}
            name={personal.full_name}
            size="lg"
            className="stu-avatar-pill stu-avatar-pill--lg"
          />
          <div className="stu-cta-card__info">
            <div className="stu-cta-card__eyebrow">
              {academic.current_class ? academic.current_class.name : 'STUDENT ENROLLED'}
            </div>
            <h2 className="stu-cta-card__title">{personal.full_name}</h2>
            <p className="stu-cta-card__desc">
              Admission: <strong>{personal.admission_number}</strong>
              {academic.school_name ? ` • ${academic.school_name}` : ''}
              {academic.form_name ? ` • ${academic.form_name}` : ''}
            </p>
          </div>
        </div>

        <div className="core-display-flex core-layout--align-center core-layout--gap-2 core-layout--wrap core-space--padding-top-2 core-border--top">
          <Badge variant="primary">{personal.gender_display}</Badge>
          <Badge variant={personal.is_active ? 'success' : 'secondary'}>
            {personal.is_active ? 'Active' : 'Archived'}
          </Badge>
          {personal.email && (
            <span className="core-type--small core-text--muted">
              <AppIcon name="mail" className="core-space--margin-end-1" />
              {personal.email}
            </span>
          )}
        </div>
      </Card>

      {/* Stats Summary Bar */}
      <div className="stu-stats-grid core-space--margin-bottom-4">
        <StatCard label="Assessments Taken" value={stats.total_completed} className="h-full p-3 text-center" />
        <StatCard label="Pass Rate" value={`${stats.pass_rate}%`} className="h-full p-3 text-center" />
        <StatCard label="Average Score" value={`${stats.avg_score}%`} className="h-full p-3 text-center" />
      </div>

      {/* Horizontal Filter Pills for Navigation Tabs */}
      <div className="stu-filter-pills" role="group" aria-label="Profile sections">
        <button
          type="button"
          className={`stu-filter-pill ${activeTab === 'academic' ? 'stu-filter-pill--active' : ''}`}
          aria-pressed={activeTab === 'academic'}
          onClick={() => setActiveTab('academic')}
        >
          <AppIcon name="graduationCap" className="core-space--margin-end-1" aria-hidden="true" />
          Academic & Cohort Roster
        </button>
        <button
          type="button"
          className={`stu-filter-pill ${activeTab === 'performance' ? 'stu-filter-pill--active' : ''}`}
          aria-pressed={activeTab === 'performance'}
          onClick={() => setActiveTab('performance')}
        >
          <AppIcon name="chartUp" className="core-space--margin-end-1" aria-hidden="true" />
          Performance & Assessment Records
        </button>
      </div>

      {/* Tab 1: Academic & Cohort Roster */}
      {activeTab === 'academic' && (
        <div className="core-display-flex core-layout--column core-layout--gap-3">
          {/* Personal Information Card */}
          <Card className="stu-card">
            <h3 className="core-type--weight-bold core-space--margin-bottom-3 stu-card__title--sm stu-text-navy">
              <AppIcon name="contact" className="core-text--primary core-space--margin-end-2" />
              Personal Information
            </h3>
            <div className="core-display-flex core-layout--column core-layout--gap-2 core-type--small">
              <div className="core-display-flex core-layout--justify-between core-space--padding-bottom-2 core-border--bottom">
                <span className="core-text--muted">Admission Number:</span>
                <strong className="core-text--dark">{personal.admission_number}</strong>
              </div>
              <div className="core-display-flex core-layout--justify-between core-space--padding-bottom-2 core-border--bottom">
                <span className="core-text--muted">Gender:</span>
                <strong className="core-text--dark">{personal.gender_display}</strong>
              </div>
              <div className="core-display-flex core-layout--justify-between core-space--padding-bottom-2 core-border--bottom">
                <span className="core-text--muted">Date of Birth:</span>
                <strong className="core-text--dark">
                  {personal.date_of_birth ? new Date(personal.date_of_birth).toLocaleDateString() : '—'}
                </strong>
              </div>
              <div className="core-display-flex core-layout--justify-between core-space--padding-bottom-2 core-border--bottom">
                <span className="core-text--muted">Parent / Guardian Contact:</span>
                <strong className="core-text--dark">{personal.parent_contact || '—'}</strong>
              </div>
              <div className="core-display-flex core-layout--justify-between">
                <span className="core-text--muted">Email:</span>
                <strong className="core-text--dark">{personal.email || '—'}</strong>
              </div>
            </div>
          </Card>

          {/* Class Enrollment History Card */}
          <Card className="stu-card">
            <div className="core-display-flex core-layout--justify-between core-layout--align-center core-space--margin-bottom-3">
              <h3 className="core-type--weight-bold core-space--margin-bottom-0 stu-card__title--sm stu-text-navy">
                <AppIcon name="history" className="core-text--primary core-space--margin-end-2" />
                Class Enrollment History
              </h3>
              <Badge variant="secondary">{enrollments.length} records</Badge>
            </div>

            {enrollments.length === 0 ? (
              <EmptyState
                title="No class history yet"
                description="Class enrollment records will appear here when available."
                className="py-4"
              />
            ) : (
              <div className="core-display-flex core-layout--column core-layout--gap-2">
                {enrollments.map((enr) => (
                  <div
                    key={enr.id}
                    className="core-space--padding-3 core-radius stu-panel-alt"
                  >
                    <div className="core-display-flex core-layout--justify-between core-layout--align-start core-layout--gap-2 core-space--margin-bottom-1">
                      <div>
                        <strong className="core-text--dark">{enr.class_name}</strong>
                        {enr.class_code && <span className="core-text--muted core-type--small core-space--margin-start-2">({enr.class_code})</span>}
                      </div>
                      <Badge variant={enr.is_active ? 'success' : 'secondary'}>
                        {enr.is_active ? 'Active' : 'Past'}
                      </Badge>
                    </div>
                    <div className="core-type--small core-text--muted core-display-flex core-layout--wrap core-layout--gap-2">
                      <span>Year: {enr.academic_year || '—'}</span>
                      <span>•</span>
                      <span>Assigned by: <span>{enr.assigned_by_name || 'System'}</span></span>
                      {enr.date_assigned && (
                        <>
                          <span>•</span>
                          <span>{new Date(enr.date_assigned).toLocaleDateString()}</span>
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      )}

      {/* Tab 2: Performance & Assessment Records */}
      {activeTab === 'performance' && (
        <div className="core-display-flex core-layout--column core-layout--gap-3">
          <Card className="stu-card">
            <h3 className="core-type--weight-bold core-space--margin-bottom-3 stu-card__title--sm stu-text-navy">
              Recent Assessment Activity
            </h3>

            {stats.recent_activity.length === 0 ? (
              <EmptyState
                title="No recent assessments"
                description="Your recent assessment activity will appear here."
                className="py-4"
              />
            ) : (
              <div className="stu-card-list core-space--margin-bottom-0">
                {stats.recent_activity.map((item) => (
                  <div key={item.id} className="stu-result-card">
                    <div className="stu-result-card__info">
                      <h4 className="stu-result-card__title">{item.quiz_title}</h4>
                      <div className="stu-result-card__sub">
                        <Badge variant="primary">{item.subject_name}</Badge>
                        {item.submitted_at && (
                          <span>{new Date(item.submitted_at).toLocaleDateString()}</span>
                        )}
                      </div>
                    </div>

                    <div className="stu-result-card__score-box">
                      <Badge variant={item.is_passed ? 'success' : 'secondary'}>
                        {item.percentage}% ({item.is_passed ? 'Passed' : 'Not yet passed'})
                      </Badge>
                      <Link
                        to={`/student/attempts/${item.id}/result`}
                        className="stu-section-head__link stu-action-link-small"
                      >
                        Scorecard
                      </Link>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      )}
    </div>
  );
};

export default StudentProfileView;
