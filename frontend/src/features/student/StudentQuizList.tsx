import { AppIcon } from '../../components/common/AppIcon';
import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { studentApi } from '../../api/student';
import type { StudentQuiz } from '../../types/student';
import { Button, type ButtonVariant } from '../../components/common/Button';
import { Alert } from '../../components/common/Alert';
import { Card } from '../../components/common/Card';
import { AssessmentCardSkeleton } from '../../components/common/Skeleton';
import { EmptyState } from '../../components/common/EmptyState';
import { Badge } from '../../components/common/Badge';
import { formatClosingInfo, formatStudentDate, getOpeningRelativeHint } from '../../utils/studentDate';
import './student.css';

type SegmentTab = 'todo' | 'done' | 'expired';

export const StudentQuizList: React.FC = () => {
  const [quizzes, setQuizzes] = useState<StudentQuiz[]>([]);
  const [className, setClassName] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<SegmentTab>('todo');
  const [searchTerm, setSearchTerm] = useState<string>('');

  const loadQuizzes = async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await studentApi.getStudentQuizzes();
      setQuizzes(Array.isArray(res) ? res : Array.isArray(res?.quizzes) ? res.quizzes : []);
      setClassName(res?.class_name);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to fetch quizzes.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadQuizzes();
  }, []);

  const getFilteredQuizzes = () => {
    let list = [...quizzes];

    if (activeTab === 'todo') {
      list = list.filter(
        (q) => q.status === 'available' || q.status === 'in_progress' || q.status === 'upcoming'
      );
      // Sort by closing time soonest
      list.sort((a, b) => {
        const aTime = a.closes_at || a.available_until;
        const bTime = b.closes_at || b.available_until;
        if (!aTime && !bTime) return 0;
        if (!aTime) return 1;
        if (!bTime) return -1;
        return new Date(aTime).getTime() - new Date(bTime).getTime();
      });
    } else if (activeTab === 'done') {
      list = list.filter((q) => q.status === 'completed');
    } else if (activeTab === 'expired') {
      list = list.filter((q) => q.status === 'expired');
    }

    if (searchTerm.trim()) {
      const term = searchTerm.toLowerCase();
      list = list.filter(
        (q) =>
          q.title.toLowerCase().includes(term) ||
          q.subject_name.toLowerCase().includes(term) ||
          (q.teacher_name && q.teacher_name.toLowerCase().includes(term))
      );
    }

    return list;
  };

  const filteredQuizzes = getFilteredQuizzes();

  const getButtonConfig = (quiz: StudentQuiz) => {
    if (quiz.status === 'in_progress' && quiz.in_progress_attempt_id) {
      return {
        label: 'Resume',
        link: `/student/take/${quiz.in_progress_attempt_id}`,
        variant: 'warning' as ButtonVariant,
      };
    }
    if (quiz.status === 'available' && quiz.can_attempt) {
      return {
        label: 'Read instructions and start',
        link: `/student/quizzes/${quiz.id}`,
        variant: 'primary' as ButtonVariant,
      };
    }
    if (quiz.status === 'completed') {
      return {
        label: 'View result',
        link: `/student/quizzes/${quiz.id}`,
        variant: 'outline-secondary' as ButtonVariant,
      };
    }
    return {
      label: 'View details',
      link: `/student/quizzes/${quiz.id}`,
      variant: 'outline-secondary' as ButtonVariant,
    };
  };

  const formatMetaLine = (quiz: StudentQuiz) => {
    const timeStr = quiz.duration_minutes > 0 ? `${quiz.duration_minutes} min` : 'Untimed';
    const sectionsCount = quiz.sections_count || quiz.sections?.length || 1;
    const sectionsStr = `${sectionsCount} ${sectionsCount === 1 ? 'section' : 'sections'}`;
    const remAttempts = Math.max(0, quiz.max_attempts - quiz.attempts_count);
    const attemptsStr = `${remAttempts} ${remAttempts === 1 ? 'attempt' : 'attempts'} left`;
    return `${timeStr} • ${sectionsStr} • ${attemptsStr}`;
  };

  return (
    <div data-testid="student-quiz-list" className="stu-quiz-list-container">
      {/* Header */}
      <div className="stu-welcome core-space--margin-bottom-4">
        <div className="stu-welcome__heading-row">
          <h1 className="stu-welcome__name">Quizzes</h1>
          {className && (
            <span className="stu-welcome__role-badge">
              <AppIcon name="graduationCap" aria-hidden="true" /> {className}
            </span>
          )}
        </div>
        <p className="stu-welcome__subtitle">
          Your assessments and assigned quizzes.
        </p>
      </div>

      {/* Segmented Control */}
      <div
        className="stu-segmented-control"
        role="group"
        aria-label="Quiz status filters"
        data-testid="quiz-segmented-control"
      >
        <button
          type="button"
          className={`stu-segmented-tab ${activeTab === 'todo' ? 'stu-segmented-tab--active' : ''}`}
          aria-pressed={activeTab === 'todo'}
          onClick={() => setActiveTab('todo')}
          data-testid="tab-todo"
        >
          To do
        </button>
        <button
          type="button"
          className={`stu-segmented-tab ${activeTab === 'done' ? 'stu-segmented-tab--active' : ''}`}
          aria-pressed={activeTab === 'done'}
          onClick={() => setActiveTab('done')}
          data-testid="tab-done"
        >
          Done
        </button>
        <button
          type="button"
          className={`stu-segmented-tab ${activeTab === 'expired' ? 'stu-segmented-tab--active' : ''}`}
          aria-pressed={activeTab === 'expired'}
          onClick={() => setActiveTab('expired')}
          data-testid="tab-expired"
        >
          Expired
        </button>
      </div>

      {/* Search Input */}
      <div className="core-space--margin-bottom-4">
        <div className="stu-search">
          <span className="stu-search__icon" aria-hidden="true">
            <AppIcon name="search" />
          </span>
          <input
            type="search"
            className="stu-search__input core-field__input"
            placeholder="Search by quiz title, subject, or teacher..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            aria-label="Search quizzes"
            data-testid="quiz-search-input"
          />
        </div>
      </div>

      {error && (
        <div data-testid="student-quiz-list-error">
          <Alert variant="danger" dismissible={false} className="core-space--margin-bottom-3">
            <h2 className="text-base font-semibold">Unable to load quizzes</h2>
            <p className="core-space--margin-bottom-2">{error}</p>
            <Button variant="outline-danger" size="sm" onClick={loadQuizzes}>
              Retry
            </Button>
          </Alert>
        </div>
      )}

      {loading ? (
        <div
          className="stu-card-list"
          aria-busy="true"
          role="status"
          aria-label="Loading quizzes"
          data-testid="quiz-list-loading"
        >
          <AssessmentCardSkeleton />
          <AssessmentCardSkeleton />
          <AssessmentCardSkeleton />
        </div>
      ) : error ? null : filteredQuizzes.length === 0 ? (
        <EmptyState
          title="No quizzes found"
          description={
            searchTerm
              ? 'No quizzes match your search filter.'
              : activeTab === 'todo'
              ? 'You have no quizzes to do right now.'
              : activeTab === 'done'
              ? 'You have not completed any quizzes yet.'
              : 'No expired quizzes found.'
          }
          icon={<AppIcon name="clipboardCheck" aria-hidden="true" />}
          className="stu-card"
        />
      ) : (
        /* Mobile-First Card List */
        <div className="stu-card-list" data-testid="quiz-cards-list">
          {filteredQuizzes.map((quiz) => {
            const btnConfig = getButtonConfig(quiz);
            const isUpcoming = quiz.status === 'upcoming';
            const closingDate = quiz.closes_at || quiz.available_until;
            const openingDate = quiz.opens_at || quiz.available_from;

            return (
              <Card key={quiz.id} className="stu-quiz-card" data-testid={`quiz-card-${quiz.id}`}>
                <div className="stu-quiz-card__header">
                  <div>
                    <h2 className="stu-quiz-card__title" data-testid={`quiz-title-${quiz.id}`}>
                      {quiz.title}
                    </h2>
                    <div className="core-display-flex core-layout--align-center core-layout--gap-2 core-layout--wrap core-space--margin-top-1">
                      <Badge variant="primary" data-testid={`quiz-subject-${quiz.id}`}>
                        {quiz.subject_name}
                      </Badge>
                      <span className="core-type--small core-text--muted" data-testid={`quiz-teacher-${quiz.id}`}>
                        By {quiz.teacher_name}
                      </span>
                    </div>
                  </div>
                  <div className="stu-quiz-card__status-wrap">
                    {quiz.status === 'in_progress' ? (
                      <Badge variant="warning" data-testid={`quiz-status-${quiz.id}`}>In progress</Badge>
                    ) : quiz.status === 'upcoming' ? (
                      <Badge variant="default" data-testid={`quiz-status-${quiz.id}`}>Upcoming</Badge>
                    ) : quiz.status === 'completed' ? (
                      <Badge variant="success" data-testid={`quiz-status-${quiz.id}`}>Completed</Badge>
                    ) : quiz.status === 'expired' ? (
                      <Badge variant="danger" data-testid={`quiz-status-${quiz.id}`}>Expired</Badge>
                    ) : (
                      <Badge variant="success" data-testid={`quiz-status-${quiz.id}`}>Available</Badge>
                    )}
                  </div>
                </div>

                {/* Closing / Opening Time with relative hint */}
                {(closingDate || openingDate) && (
                  <div className="core-type--small core-text--muted core-space--margin-top-2" data-testid={`quiz-timing-${quiz.id}`}>
                    <AppIcon name="clock" aria-hidden="true" className="core-space--margin-right-1" />
                    {isUpcoming && openingDate ? (
                      <span>
                        Opens {formatStudentDate(openingDate)}
                        {getOpeningRelativeHint(openingDate) && (
                          <strong className="core-space--margin-left-1">({getOpeningRelativeHint(openingDate)})</strong>
                        )}
                      </span>
                    ) : closingDate ? (
                      <span>
                        Closes {formatClosingInfo(closingDate).fullDisplay}
                      </span>
                    ) : null}
                  </div>
                )}

                {/* Single Meta Line (time, sections, attempts) */}
                <div className="stu-quiz-card__single-meta" data-testid={`quiz-meta-${quiz.id}`}>
                  {formatMetaLine(quiz)}
                </div>

                {/* One Primary Button */}
                <div className="stu-quiz-card__footer">
                    <Button asChild size="sm" variant={btnConfig.variant} className="w-full stu-min-h-44">
                      <Link to={btnConfig.link} data-testid={`quiz-action-btn-${quiz.id}`}>
                        {btnConfig.label} →
                      </Link>
                    </Button>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default StudentQuizList;
