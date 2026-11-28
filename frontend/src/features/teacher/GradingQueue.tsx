import React, { useEffect, useState, useCallback } from 'react';
import { fetchTeacherGradingQueue } from '../../api/teacher';
import { Link } from 'react-router-dom';
import type { GradingQueueItem } from '../../types';
import { DataTable, type Column } from '../../components/table/DataTable';
import { Alert } from '../../components/common/Alert';
import { Button } from '../../components/common/Button';
import { Badge } from '../../components/common/Badge';
import { StatCard } from '../../components/common/StatCard';
import { AppIcon } from '../../components/common/AppIcon';
import './teacher.css';

export const GradingQueue: React.FC = () => {
  const [items, setItems] = useState<GradingQueueItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [showCompleted, setShowCompleted] = useState(false);
  const [page, setPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number>(25);
  const [totalCount, setTotalCount] = useState<number>(0);

  const loadQueue = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetchTeacherGradingQueue({
        includeGraded: showCompleted,
        page,
        page_size: pageSize,
      });
      setItems(response.results);
      setTotalCount(typeof response.count === 'number' ? response.count : response.results.length);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load grading queue.');
    } finally {
      setLoading(false);
    }
  }, [showCompleted, page, pageSize]);

  useEffect(() => {
    loadQueue();
  }, [loadQueue]);

  const uniqueQuizzesCount = new Set(items.map((i) => i.quiz_id)).size;

  const columns: Column<GradingQueueItem>[] = [
    {
      id: 'student',
      header: 'Student',
      sortable: true,
      sortValue: (row) => row.student_name,
      accessor: (row) => (
        <div>
          <span className="core-type--weight-semibold core-text--dark">{row.student_name}</span>
          <div className="core-type--small core-text--muted">{row.admission_number} · {row.class_name}</div>
        </div>
      ),
    },
    {
      id: 'quiz',
      header: 'Quiz',
      sortable: true,
      sortValue: (row) => row.quiz_title,
      accessor: (row) => <span className="core-type--weight-medium core-text--dark">{row.quiz_title}</span>,
    },
    {
      id: 'ungraded',
      header: showCompleted ? 'Grading status' : 'Pending Responses',
      sortable: true,
      align: 'center',
      sortValue: (row) => row.ungraded_responses_count,
      accessor: (row) => (
        <Badge variant={row.is_graded ? 'success' : 'warning'}>
          {row.is_graded
            ? 'All graded'
            : `${row.ungraded_responses_count} response${row.ungraded_responses_count === 1 ? '' : 's'}`}
        </Badge>
      ),
    },
    {
      id: 'submitted_at',
      header: 'Submitted',
      sortable: true,
      sortValue: (row) => row.submitted_at,
      accessor: (row) => {
        if (!row.submitted_at) return '—';
        return <small className="core-text--muted">{row.submitted_at.split('T')[0]}</small>;
      },
    },
    {
      id: 'actions',
      header: 'Actions',
      align: 'center',
      accessor: (row) => (
        <Link to={`/teacher/grading/${row.id}`} className="core-button core-button--sm core-button--primary core-space--padding-y-0 core-space--padding-x-2">
          {row.is_graded ? 'Edit grade' : 'Grade'} &rarr;
        </Link>
      ),
    },
  ];

  return (
    <div className="assessment-page core-container core-space--padding-y-4 teacher-grading-page" data-testid="teacher-grading-queue">
      <div className="core-display-flex core-layout--wrap core-layout--justify-between core-layout--align-center core-space--margin-bottom-4 core-layout--gap-3">
        <div>
          <h2 className="core-type--heading-3 core-type--weight-bold core-text--dark core-space--margin-bottom-1">
            {showCompleted ? 'Completed Manual Grades' : 'Manual Grading Queue'}
          </h2>
          <p className="core-text--muted core-space--margin-bottom-0">
            {showCompleted
              ? 'Reopen a completed submission to adjust marks or feedback.'
              : 'Submitted answers that need instructor evaluation'}
          </p>
        </div>
        <div className="core-display-flex core-layout--gap-2">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              setShowCompleted((current) => !current);
              setPage(1);
            }}
            disabled={loading}
          >
            {showCompleted ? 'Show pending' : 'Show completed'}
          </Button>
          <Button variant="secondary" size="sm" onClick={loadQueue} disabled={loading}>
            Refresh
          </Button>
        </div>
      </div>

      {error && (
        <Alert variant="danger" dismissible onDismiss={() => setError(null)}>
          {error}
        </Alert>
      )}

      {/* Metrics */}
      <div className="core-grid core-grid--gap-3 core-space--margin-bottom-4">
        <div className="core-grid__span-12 core-grid__span-sm-6">
          <StatCard
            label={showCompleted ? 'Completed Attempts' : 'Attempts to Grade'}
            value={totalCount}
            icon={
              <span className="core-badge core-surface--warning-subtle core-text--warning core-space--padding-2 rounded-xl">
                <AppIcon name="squarePen" className="core-type--size-4" />
              </span>
            }
            className="teacher-stat-card teacher-stat-card--warning"
          />
        </div>
        <div className="core-grid__span-12 core-grid__span-sm-6">
          <StatCard
            label="Affected Quizzes"
            value={uniqueQuizzesCount}
            icon={
              <span className="core-badge core-surface--primary-subtle core-text--primary core-space--padding-2 rounded-xl">
                <AppIcon name="badgeHelp" className="core-type--size-4" />
              </span>
            }
            className="teacher-stat-card teacher-stat-card--primary"
          />
        </div>
      </div>

      <div className="core-card core-shadow--sm core-border--none">
        <div className="core-card__body core-space--padding-0">
          <DataTable<GradingQueueItem>
            columns={columns}
            data={items}
            keyExtractor={(row) => row.id}
            loading={loading}
            searchable={true}
            onPageSizeChange={(nextPageSize) => {
              setPageSize(nextPageSize);
              setPage(1);
            }}
            defaultPageSize={pageSize}
            hidePagination={true}
            searchPlaceholder="Search by student name or quiz title..."
            emptyTitle={showCompleted ? 'No completed grades yet' : 'All Caught Up!'}
            emptyDescription={showCompleted
              ? 'Completed submissions with manual grades will appear here.'
              : 'There are currently no student responses awaiting manual evaluation.'}
          />
          <div className="data-table__pagination-bar core-space--padding-3" data-testid="grading-pagination">
            <span className="data-table__range">
              Showing {totalCount > 0 ? (page - 1) * pageSize + 1 : 0}–{Math.min(page * pageSize, totalCount)} of {totalCount}
            </span>
            <div className="data-table__pagination">
              <Button
                variant="outline-secondary"
                size="sm"
                disabled={page <= 1 || loading}
                onClick={() => setPage((current) => Math.max(1, current - 1))}
                aria-label="Previous page"
              >
                Previous
              </Button>
              <span className="core-type--small core-text--muted core-space--padding-x-2">
                Page {page} of {Math.max(1, Math.ceil(totalCount / pageSize))}
              </span>
              <Button
                variant="outline-secondary"
                size="sm"
                disabled={page >= Math.ceil(totalCount / pageSize) || loading}
                onClick={() => setPage((current) => Math.min(Math.ceil(totalCount / pageSize), current + 1))}
                aria-label="Next page"
              >
                Next
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
