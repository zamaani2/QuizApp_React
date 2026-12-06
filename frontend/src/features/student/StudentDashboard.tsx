import { AppIcon } from '../../components/common/AppIcon';
import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { studentApi } from '../../api/student';
import type { StudentDashboardData } from '../../types/student';
import { Button } from '../../components/common/Button';
import { Badge } from '../../components/common/Badge';
import { StatCard } from '../../components/common/StatCard';
import { Alert } from '../../components/common/Alert';
import { Card } from '../../components/common/Card';
import { EmptyState } from '../../components/common/EmptyState';
import { MetricCardSkeleton, AssessmentCardSkeleton, DashboardPanelSkeleton } from '../../components/common/Skeleton';
import { formatClosingInfo, formatStudentDate, getOpeningRelativeHint } from '../../utils/studentDate';
import './student.css';

interface UpNextItem {
  type: 'in_progress' | 'available' | 'upcoming';
  id: number;
  quizId: number;
  title: string;
  subjectName: string;
  durationMinutes: number;
  sectionsCount: number;
  remainingAttempts: number;
  dateStr: string | null;
  isOpeningDate?: boolean;
  timeLeftSeconds?: number | null;
  buttonLabel: 'Continue' | 'Read instructions and start';
  buttonLink: string;
}

export const StudentDashboard: React.FC = () => {
  const [data, setData] = useState<StudentDashboardData | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const loadDashboard = async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await studentApi.getStudentDashboard();
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load student dashboard.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDashboard();
  }, []);

  if (loading) {
    return (
      <div
        className="stu-dashboard"
        data-testid="student-dashboard-loading"
        aria-busy="true"
        role="status"
        aria-label="Loading dashboard"
      >
        <div className="stu-stats-grid core-space--margin-bottom-5">
          <MetricCardSkeleton />
          <MetricCardSkeleton />
          <MetricCardSkeleton />
        </div>
        <div className="stu-dashboard__panels-grid">
          <AssessmentCardSkeleton />
          <DashboardPanelSkeleton rows={3} />
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div data-testid="student-dashboard-error">
        <Alert variant="danger" dismissible={false}>
          <h2 className="text-base font-semibold">Unable to load student dashboard</h2>
          <p className="core-space--margin-bottom-2">{error || 'An unexpected error occurred.'}</p>
          <Button variant="outline-danger" size="sm" onClick={loadDashboard}>
            Retry
          </Button>
        </Alert>
      </div>
    );
  }

  // --- ONE 'Up next' selection rule ---
  let upNext: UpNextItem | null = null;
  const usedQuizIds = new Set<number>();

  if (data.in_progress_attempts && data.in_progress_attempts.length > 0) {
    const inProg = data.in_progress_attempts[0];
    const maxAtt = inProg.max_attempts || 1;
    const attNum = inProg.attempt_number || 1;
    upNext = {
      type: 'in_progress',
      id: inProg.id,
      quizId: inProg.quiz_id,
      title: inProg.quiz_title,
      subjectName: inProg.subject_name || 'General',
      durationMinutes: inProg.duration_minutes || 0,
      sectionsCount: inProg.sections_count || inProg.sections?.length || 1,
      remainingAttempts: Math.max(0, maxAtt - attNum),
      dateStr: inProg.closes_at || inProg.available_until || null,
      timeLeftSeconds: inProg.time_remaining_seconds,
      buttonLabel: 'Continue',
      buttonLink: `/student/take/${inProg.id}`,
    };
    usedQuizIds.add(inProg.quiz_id);
  } else if (data.available_quizzes && data.available_quizzes.length > 0) {
    // Available quiz closing soonest
    const sortedAvailable = [...data.available_quizzes].sort((a, b) => {
      const aTime = a.closes_at || a.available_until;
      const bTime = b.closes_at || b.available_until;
      if (!aTime && !bTime) return 0;
      if (!aTime) return 1;
      if (!bTime) return -1;
      return new Date(aTime).getTime() - new Date(bTime).getTime();
    });
    const avail = sortedAvailable[0];
    const maxAtt = avail.max_attempts || 1;
    const attCount = avail.attempts_count || 0;
    upNext = {
      type: 'available',
      id: avail.id,
      quizId: avail.id,
      title: avail.title,
      subjectName: avail.subject_name || 'General',
      durationMinutes: avail.duration_minutes || 0,
      sectionsCount: avail.sections_count || avail.sections?.length || 1,
      remainingAttempts: Math.max(0, maxAtt - attCount),
      dateStr: avail.closes_at || avail.available_until || null,
      buttonLabel: 'Read instructions and start',
      buttonLink: `/student/quizzes/${avail.id}`,
    };
    usedQuizIds.add(avail.id);
  } else if (data.upcoming_quizzes && data.upcoming_quizzes.length > 0) {
    // Next upcoming one
    const sortedUpcoming = [...data.upcoming_quizzes].sort((a, b) => {
      const aTime = a.opens_at || a.available_from;
      const bTime = b.opens_at || b.available_from;
      if (!aTime && !bTime) return 0;
      if (!aTime) return 1;
      if (!bTime) return -1;
      return new Date(aTime).getTime() - new Date(bTime).getTime();
    });
    const upc = sortedUpcoming[0];
    upNext = {
      type: 'upcoming',
      id: upc.id,
      quizId: upc.id,
      title: upc.title,
      subjectName: upc.subject_name || 'General',
      durationMinutes: upc.duration_minutes || 0,
      sectionsCount: upc.sections_count || upc.sections?.length || 1,
      remainingAttempts: upc.max_attempts || 1,
      dateStr: upc.opens_at || upc.available_from || null,
      isOpeningDate: true,
      buttonLabel: 'Read instructions and start',
      buttonLink: `/student/quizzes/${upc.id}`,
    };
    usedQuizIds.add(upc.id);
  }

  // --- 'Coming up' (next 3, each with a status chip, excluding upNext) ---
  interface ComingUpCandidate {
    id: number;
    quizId: number;
    title: string;
    subjectName: string;
    durationMinutes: number;
    sectionsCount: number;
    status: 'in_progress' | 'available' | 'upcoming';
    dateStr: string | null;
    isOpeningDate?: boolean;
    link: string;
  }

  const comingUpCandidates: ComingUpCandidate[] = [];

  // Add other in-progress
  if (data.in_progress_attempts) {
    for (const inProg of data.in_progress_attempts) {
      if (upNext?.type === 'in_progress' && upNext.id === inProg.id) continue;
      comingUpCandidates.push({
        id: inProg.id,
        quizId: inProg.quiz_id,
        title: inProg.quiz_title,
        subjectName: inProg.subject_name || 'General',
        durationMinutes: inProg.duration_minutes || 0,
        sectionsCount: inProg.sections_count || inProg.sections?.length || 1,
        status: 'in_progress',
        dateStr: inProg.closes_at || inProg.available_until || null,
        link: `/student/take/${inProg.id}`,
      });
    }
  }

  // Add other available quizzes
  if (data.available_quizzes) {
    for (const q of data.available_quizzes) {
      if (usedQuizIds.has(q.id)) continue;
      comingUpCandidates.push({
        id: q.id,
        quizId: q.id,
        title: q.title,
        subjectName: q.subject_name || 'General',
        durationMinutes: q.duration_minutes || 0,
        sectionsCount: q.sections_count || q.sections?.length || 1,
        status: 'available',
        dateStr: q.closes_at || q.available_until || null,
        link: `/student/quizzes/${q.id}`,
      });
    }
  }

  // Add upcoming quizzes
  if (data.upcoming_quizzes) {
    for (const q of data.upcoming_quizzes) {
      if (usedQuizIds.has(q.id)) continue;
      comingUpCandidates.push({
        id: q.id,
        quizId: q.id,
        title: q.title,
        subjectName: q.subject_name || 'General',
        durationMinutes: q.duration_minutes || 0,
        sectionsCount: q.sections_count || q.sections?.length || 1,
        status: 'upcoming',
        dateStr: q.opens_at || q.available_from || null,
        isOpeningDate: true,
        link: `/student/quizzes/${q.id}`,
      });
    }
  }

  const comingUpList = comingUpCandidates.slice(0, 3);
  const latestResult = data.recent_attempts && data.recent_attempts.length > 0 ? data.recent_attempts[0] : null;

  const formatMetaLine = (duration: number, sections: number, remainingAttempts?: number) => {
    const timeStr = duration > 0 ? `${duration} min` : 'Untimed';
    const secStr = `${sections} ${sections === 1 ? 'section' : 'sections'}`;
    if (remainingAttempts !== undefined) {
      const attStr = `${remainingAttempts} ${remainingAttempts === 1 ? 'attempt' : 'attempts'} left`;
      return `${timeStr} • ${secStr} • ${attStr}`;
    }
    return `${timeStr} • ${secStr}`;
  };

  const formatSecondsLeft = (secs: number) => {
    const mins = Math.floor(secs / 60);
    const rem = secs % 60;
    return `${mins}:${rem < 10 ? '0' : ''}${rem} left`;
  };

  return (
    <div data-testid="student-dashboard" className="stu-dashboard-container">
      {/* 1. Greeting with class and term */}
      <div className="stu-welcome core-space--margin-bottom-4">
        <div className="stu-welcome__heading-row">
          <h1 className="stu-welcome__name" data-testid="dashboard-greeting">
            Welcome back, {data.student_name}!
          </h1>
        </div>
        <p className="stu-welcome__subtitle core-space--margin-top-1" data-testid="dashboard-class-term">
          {data.class_name ? `Class: ${data.class_name}` : 'Class not assigned'}
          {data.term ? ` • ${data.term}` : ''}
          {data.academic_year ? ` • ${data.academic_year}` : ''}
        </p>
      </div>

      {/* 1.5 Academic Statistics */}
      <div className="stu-stats-grid stu-stats-grid--4 core-space--margin-bottom-4" data-testid="dashboard-stats-grid">
        <div data-testid="stat-available">
          <StatCard label="Available" value={data.total_available ?? 0} className="h-full p-3 text-center" />
        </div>
        <div data-testid="stat-in-progress">
          <StatCard label="In Progress" value={data.total_in_progress ?? 0} className="h-full p-3 text-center" />
        </div>
        <div data-testid="stat-completed">
          <StatCard label="Completed" value={data.total_completed ?? 0} className="h-full p-3 text-center" />
        </div>
        <div data-testid="stat-avg-score">
          <StatCard
            label="Avg. Score"
            value={data.avg_score != null ? `${Math.round(data.avg_score)}%` : '—'}
            className="h-full p-3 text-center"
          />
        </div>
      </div>

      {/* 2. ONE 'Up next' Card */}
      <div className="stu-section-head core-space--margin-bottom-2">
        <div className="stu-section-head__title-group">
          <h2 className="stu-section-head__title">Up next</h2>
          <p className="stu-section-head__subtitle">What to focus on right now</p>
        </div>
      </div>

      {upNext ? (
        <Card className="stu-up-next-card" data-testid="up-next-card">
          <div className="stu-up-next-card__badge-row">
            <Badge variant="primary" data-testid="up-next-subject">
              {upNext.subjectName}
            </Badge>
            {upNext.type === 'in_progress' ? (
              <Badge variant="warning">
                In progress{upNext.timeLeftSeconds != null ? ` • ${formatSecondsLeft(upNext.timeLeftSeconds)}` : ''}
              </Badge>
            ) : upNext.type === 'upcoming' ? (
              <Badge variant="default">Upcoming</Badge>
            ) : (
              <Badge variant="success">Available</Badge>
            )}
          </div>

          <h3 className="stu-up-next-card__title" data-testid="up-next-title">
            {upNext.title}
          </h3>

          {upNext.dateStr && (
            <div className="stu-up-next-card__timing" data-testid="up-next-closing-time">
              <AppIcon name="clock" aria-hidden="true" />
              {upNext.isOpeningDate ? (
                <span>
                  Opens {formatStudentDate(upNext.dateStr)}
                  {getOpeningRelativeHint(upNext.dateStr) && (
                    <strong className="core-space--margin-left-1">({getOpeningRelativeHint(upNext.dateStr)})</strong>
                  )}
                </span>
              ) : (
                <span>
                  Closes {formatClosingInfo(upNext.dateStr).fullDisplay}
                </span>
              )}
            </div>
          )}

          <div className="stu-meta-line" data-testid="up-next-meta-line">
            {formatMetaLine(upNext.durationMinutes, upNext.sectionsCount, upNext.remainingAttempts)}
          </div>

          <Button
            asChild
            variant={upNext.type === 'in_progress' ? 'warning' : 'primary'}
            className="w-full sm:w-auto stu-min-h-44"
          >
            <Link to={upNext.buttonLink} data-testid="up-next-action-btn">
              {upNext.buttonLabel} →
            </Link>
          </Button>
        </Card>
      ) : (
        <div data-testid="up-next-empty">
          <EmptyState
            title="All caught up!"
            description="You have no pending assessments right now. Check back soon."
            icon={<AppIcon name="circleCheck" className="text-success" />}
            className="stu-card core-space--padding-y-4 core-space--margin-bottom-4"
          />
        </div>
      )}

      {/* 3. 'Coming up' (next 3, each with a status chip) */}
      <div className="stu-section-head core-space--margin-bottom-2">
        <div className="stu-section-head__title-group">
          <h2 className="stu-section-head__title">Coming up</h2>
          <p className="stu-section-head__subtitle">Your upcoming schedule</p>
        </div>
        <Link to="/student/quizzes" className="stu-section-head__link">
          View all quizzes →
        </Link>
      </div>

      {comingUpList.length === 0 ? (
        <div data-testid="coming-up-empty">
          <EmptyState
            title="Nothing else coming up"
            description="No further upcoming quizzes are scheduled."
            icon={<AppIcon name="calendarCheck" className="text-muted-foreground" />}
            className="stu-card core-space--padding-y-4 core-space--margin-bottom-4"
          />
        </div>
      ) : (
        <div className="stu-card-list core-space--margin-bottom-4" data-testid="coming-up-list">
          {comingUpList.map((item, idx) => (
            <Card key={item.id || idx} className="stu-quiz-card" data-testid={`coming-up-item-${idx}`}>
              <div className="stu-quiz-card__header">
                <div>
                  <h3 className="stu-quiz-card__title stu-card__title--md">{item.title}</h3>
                  <Badge variant="primary">{item.subjectName}</Badge>
                </div>
                {item.status === 'in_progress' ? (
                  <Badge variant="warning" data-testid={`status-chip-${idx}`}>In progress</Badge>
                ) : item.status === 'upcoming' ? (
                  <Badge variant="default" data-testid={`status-chip-${idx}`}>Upcoming</Badge>
                ) : (
                  <Badge variant="success" data-testid={`status-chip-${idx}`}>Available</Badge>
                )}
              </div>

              {item.dateStr && (
                <div className="core-type--small core-text--muted core-space--margin-top-1">
                  {item.isOpeningDate ? (
                    <>Opens {formatStudentDate(item.dateStr)}</>
                  ) : (
                    <>Closes {formatClosingInfo(item.dateStr).fullDisplay}</>
                  )}
                </div>
              )}

              <div className="stu-quiz-card__single-meta">
                {formatMetaLine(item.durationMinutes, item.sectionsCount)}
              </div>

              <div className="stu-quiz-card__footer">
                <Button asChild size="sm" variant="outline-secondary" className="w-full">
                  <Link to={item.link}>
                    {item.status === 'in_progress' ? 'Resume' : 'View details'} →
                  </Link>
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* 4. 'Latest result' */}
      <div className="stu-section-head core-space--margin-bottom-2">
        <div className="stu-section-head__title-group">
          <h2 className="stu-section-head__title">Latest result</h2>
          <p className="stu-section-head__subtitle">Your most recently completed assessment</p>
        </div>
        <Link to="/student/attempts" className="stu-section-head__link">
          All results →
        </Link>
      </div>

      {latestResult ? (
        <Card className="stu-card core-space--margin-bottom-4" data-testid="latest-result-card">
          <div className="stu-result-card__info">
            <div className="core-display-flex core-layout--align-center core-layout--gap-2 core-space--margin-bottom-1">
              <h3 className="stu-result-card__title core-space--margin-bottom-0" data-testid="latest-result-title">
                {latestResult.quiz_title}
              </h3>
              <Badge variant="primary">{latestResult.subject_name}</Badge>
            </div>
            <div className="core-type--small core-text--muted">
              {latestResult.submitted_at && <span>Completed {formatStudentDate(latestResult.submitted_at)}</span>}
            </div>
          </div>

          <div className="core-display-flex core-layout--justify-between core-layout--align-center core-space--margin-top-3 core-border--top core-space--padding-top-3">
            <div>
              {latestResult.results_available ? (
                <div className="core-display-flex core-layout--align-center core-layout--gap-2">
                  <Badge
                    variant={latestResult.is_passed ? 'success' : 'secondary'}
                    data-testid="latest-result-status-badge"
                  >
                    {latestResult.is_passed ? 'Passed' : 'Not yet passed'}
                  </Badge>
                  <span className="core-type--base core-type--weight-bold" data-testid="latest-result-score">
                    {latestResult.percentage}% ({latestResult.score}/{latestResult.total_marks})
                  </span>
                </div>
              ) : (
                <span className="stu-badge stu-badge--warning">Results pending</span>
              )}
            </div>

            {latestResult.results_available ? (
              <Button asChild variant="link" size="sm">
                <Link
                  to={`/student/attempts/${latestResult.id}/result`}
                  data-testid="latest-result-review-link"
                >
                  Review result →
                </Link>
              </Button>
            ) : null}
          </div>
        </Card>
      ) : (
        <div data-testid="latest-result-empty">
          <EmptyState
            title="No results yet"
            description="Your completed assessment results will appear here."
            icon={<AppIcon name="history" className="text-muted-foreground" />}
            className="stu-card core-space--padding-y-4"
          />
        </div>
      )}
    </div>
  );
};

export default StudentDashboard;
