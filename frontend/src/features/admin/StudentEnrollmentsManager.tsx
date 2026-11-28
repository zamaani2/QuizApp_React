import { AppIcon } from '../../components/common/AppIcon';
import React, { useEffect, useState, useCallback } from 'react';
import { allocationsApi } from '../../api/allocations';
import type { StudentEnrollment, EnrollmentLookups, PromotionResult } from '../../types';
import { DataTable, type Column } from '../../components/table/DataTable';
import { Alert } from '../../components/common/Alert';
import { Button } from '../../components/common/Button';
import { SideDrawer } from '../../components/common/SideDrawer';
import { ConfirmDialog } from '../../components/common/ConfirmDialog';
import './StudentEnrollmentsManager.css';

export const StudentEnrollmentsManager: React.FC = () => {
  const [enrollments, setEnrollments] = useState<StudentEnrollment[]>([]);
  const [lookups, setLookups] = useState<EnrollmentLookups | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [page, setPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number>(50);
  const [totalCount, setTotalCount] = useState<number>(0);
  const [search, setSearch] = useState<string>('');

  // Filters
  const [selectedSchoolId, setSelectedSchoolId] = useState<number | 'all'>('all');
  const [selectedClassId, setSelectedClassId] = useState<number | 'all'>('all');
  const [selectedStudentId, setSelectedStudentId] = useState<number | 'all'>('all');
  const [activeFilter, setActiveFilter] = useState<'all' | 'true' | 'false'>('all');

  // Single Enroll Modal
  const [isSingleModalOpen, setIsSingleModalOpen] = useState<boolean>(false);
  const [singleStudentId, setSingleStudentId] = useState<number | ''>('');
  const [singleClassId, setSingleClassId] = useState<number | ''>('');
  const [singleSubmitting, setSingleSubmitting] = useState<boolean>(false);
  const [singleError, setSingleError] = useState<string | null>(null);

  // Bulk Enroll Modal
  const [isBulkModalOpen, setIsBulkModalOpen] = useState<boolean>(false);
  const [bulkClassId, setBulkClassId] = useState<number | ''>('');
  const [bulkStudentIds, setBulkStudentIds] = useState<number[]>([]);
  const [bulkSearch, setBulkSearch] = useState<string>('');
  const [bulkSubmitting, setBulkSubmitting] = useState<boolean>(false);
  const [bulkError, setBulkError] = useState<string | null>(null);

  // Edit / Transfer Modal
  const [isEditModalOpen, setIsEditModalOpen] = useState<boolean>(false);
  const [editingEnrollment, setEditingEnrollment] = useState<StudentEnrollment | null>(null);
  const [transferClassId, setTransferClassId] = useState<number | ''>('');
  const [transferActive, setTransferActive] = useState<boolean>(true);
  const [editSubmitting, setEditSubmitting] = useState<boolean>(false);
  const [editError, setEditError] = useState<string | null>(null);

  // Delete Confirm Dialog
  const [deleteTarget, setDeleteTarget] = useState<StudentEnrollment | null>(null);
  const [deleteLoading, setDeleteLoading] = useState<boolean>(false);
  const [selectedEnrollmentIds, setSelectedEnrollmentIds] = useState<number[]>([]);
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  const [bulkDeleteLoading, setBulkDeleteLoading] = useState(false);

  // Class promotion
  const [isPromotionModalOpen, setIsPromotionModalOpen] = useState(false);
  const [promotionSourceClassId, setPromotionSourceClassId] = useState<number | ''>('');
  const [promotionTargetClassId, setPromotionTargetClassId] = useState<number | ''>('');
  const [promotionExcludeStudentIds, setPromotionExcludeStudentIds] = useState<number[]>([]);
  const [promotionPreview, setPromotionPreview] = useState<PromotionResult | null>(null);
  const [promotionPreviewKey, setPromotionPreviewKey] = useState<string | null>(null);
  const [promotionConfirmOpen, setPromotionConfirmOpen] = useState(false);
  const [promotionLoading, setPromotionLoading] = useState(false);
  const [promotionError, setPromotionError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [lookupRes, enrRes] = await Promise.all([
        allocationsApi.getEnrollmentLookups(
          selectedSchoolId === 'all' ? undefined : selectedSchoolId,
        ),
        allocationsApi.getEnrollments({
          search,
          class_id: selectedClassId === 'all' ? undefined : selectedClassId,
          student_id: selectedStudentId === 'all' ? undefined : selectedStudentId,
          is_active: activeFilter === 'true' ? true : activeFilter === 'false' ? false : undefined,
          school_id: selectedSchoolId === 'all' ? undefined : selectedSchoolId,
          page,
          page_size: pageSize,
        }),
      ]);
      setLookups(lookupRes);
      setEnrollments(enrRes.enrollments);
      setTotalCount(typeof enrRes.count === 'number' ? enrRes.count : enrRes.enrollments.length);
      setPage(enrRes.page ?? page);
      setPageSize(enrRes.page_size ?? pageSize);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load enrollment records.');
    } finally {
      setLoading(false);
    }
  }, [selectedSchoolId, selectedClassId, selectedStudentId, activeFilter, search, page, pageSize]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    setSelectedEnrollmentIds([]);
  }, [selectedSchoolId, selectedClassId, selectedStudentId, activeFilter]);

  const openSingleModal = () => {
    setSingleStudentId('');
    setSingleClassId(selectedClassId !== 'all' ? selectedClassId : lookups?.classes[0]?.id || '');
    setSingleError(null);
    setIsSingleModalOpen(true);
  };

  const handleSingleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!singleStudentId || !singleClassId) {
      setSingleError('Please select both a student and a target class.');
      return;
    }

    setSingleSubmitting(true);
    setSingleError(null);
    try {
      const res = await allocationsApi.createEnrollment({
        student_id: Number(singleStudentId),
        class_id: Number(singleClassId),
      });
      setSuccessMessage(res.message);
      setIsSingleModalOpen(false);
      void loadData();
    } catch (err) {
      setSingleError(err instanceof Error ? err.message : 'Enrollment failed.');
    } finally {
      setSingleSubmitting(false);
    }
  };

  const openBulkModal = () => {
    setBulkClassId(selectedClassId !== 'all' ? selectedClassId : lookups?.classes[0]?.id || '');
    setBulkStudentIds([]);
    setBulkSearch('');
    setBulkError(null);
    setIsBulkModalOpen(true);
  };

  const handleBulkSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bulkClassId || bulkStudentIds.length === 0) {
      setBulkError('Please select a target class and at least one student.');
      return;
    }

    setBulkSubmitting(true);
    setBulkError(null);
    try {
      const res = await allocationsApi.bulkEnrollStudents({
        class_id: Number(bulkClassId),
        student_ids: bulkStudentIds,
      });
      setSuccessMessage(res.message);
      setIsBulkModalOpen(false);
      await loadData();
      if (res.errors.length) {
        setError((previous) =>
          [previous, ...res.errors].filter(Boolean).join(' '),
        );
      }
    } catch (err) {
      setBulkError(err instanceof Error ? err.message : 'Bulk enrollment failed.');
    } finally {
      setBulkSubmitting(false);
    }
  };

  const openEditModal = (enr: StudentEnrollment) => {
    setEditingEnrollment(enr);
    setTransferClassId(enr.assigned_class_id);
    setTransferActive(enr.is_active);
    setEditError(null);
    setIsEditModalOpen(true);
  };

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingEnrollment || !transferClassId) return;

    setEditSubmitting(true);
    setEditError(null);
    try {
      const res = await allocationsApi.updateEnrollment(editingEnrollment.id, {
        class_id: Number(transferClassId),
        is_active: transferActive,
      });
      setSuccessMessage(res.message);
      setIsEditModalOpen(false);
      void loadData();
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Failed to update enrollment.');
    } finally {
      setEditSubmitting(false);
    }
  };

  const handleDeleteConfirm = async () => {
    if (!deleteTarget) return;
    setDeleteLoading(true);
    try {
      const res = await allocationsApi.deleteEnrollment(deleteTarget.id);
      setSuccessMessage(res.message);
      setDeleteTarget(null);
      loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove enrollment.');
      setDeleteTarget(null);
    } finally {
      setDeleteLoading(false);
    }
  };

  const handleBulkDeleteConfirm = async () => {
    if (selectedEnrollmentIds.length === 0) return;
    const selectedSchools = new Set(
      enrollments
        .filter((enrollment) => selectedEnrollmentIds.includes(enrollment.id))
        .map((enrollment) => enrollment.school_id)
        .filter((schoolId): schoolId is number => schoolId !== null),
    );
    if (lookups?.schools && selectedSchools.size !== 1) {
      setError('Select enrollments from one school at a time. Filter by school before removing records.');
      setBulkDeleteOpen(false);
      return;
    }
    setBulkDeleteLoading(true);
    try {
      const targetSchoolId = lookups?.schools
        ? Array.from(selectedSchools)[0]
        : undefined;
      const res = await allocationsApi.bulkDeleteEnrollments(
        selectedEnrollmentIds,
        targetSchoolId,
      );
      setSuccessMessage(res.message);
      setSelectedEnrollmentIds([]);
      setBulkDeleteOpen(false);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove selected enrollments.');
      setBulkDeleteOpen(false);
    } finally {
      setBulkDeleteLoading(false);
    }
  };

  const openPromotionModal = () => {
    setPromotionSourceClassId(
      selectedClassId !== 'all' ? selectedClassId : '',
    );
    setPromotionTargetClassId('');
    setPromotionExcludeStudentIds([]);
    setPromotionPreview(null);
    setPromotionPreviewKey(null);
    setPromotionError(null);
    setIsPromotionModalOpen(true);
  };

  const promotionRequestKey = (
    sourceClassId: number | '',
    targetClassId: number | '',
    excludedIds: number[],
  ) =>
    `${sourceClassId}:${targetClassId}:${[...excludedIds].sort((a, b) => a - b).join(',')}`;

  const currentPromotionPreviewKey = promotionRequestKey(
    promotionSourceClassId,
    promotionTargetClassId,
    promotionExcludeStudentIds,
  );
  const hasCurrentPromotionPreview =
    promotionPreview !== null && promotionPreviewKey === currentPromotionPreviewKey;

  const handlePromotionPreview = async () => {
    if (!promotionSourceClassId || !promotionTargetClassId) {
      setPromotionError('Select both a source class and a later-year target class.');
      return;
    }

    setPromotionLoading(true);
    setPromotionError(null);
    try {
      const preview = await allocationsApi.promoteClass({
        source_class_id: Number(promotionSourceClassId),
        target_class_id: Number(promotionTargetClassId),
        exclude_student_ids: promotionExcludeStudentIds,
        dry_run: true,
      });
      setPromotionPreview(preview);
      setPromotionPreviewKey(currentPromotionPreviewKey);
    } catch (err) {
      setPromotionError(err instanceof Error ? err.message : 'Promotion preview failed.');
      setPromotionPreview(null);
      setPromotionPreviewKey(null);
    } finally {
      setPromotionLoading(false);
    }
  };

  const handlePromotionConfirm = async () => {
    if (!promotionSourceClassId || !promotionTargetClassId || !hasCurrentPromotionPreview) {
      return;
    }

    setPromotionLoading(true);
    setPromotionError(null);
    try {
      const result = await allocationsApi.promoteClass({
        source_class_id: Number(promotionSourceClassId),
        target_class_id: Number(promotionTargetClassId),
        exclude_student_ids: promotionExcludeStudentIds,
        dry_run: false,
      });
      const overflowMessage = result.capacity_overflow.length
        ? ` ${result.capacity_overflow.length} student(s) did not fit in the target class.`
        : '';
      setSuccessMessage(
        `Promoted ${result.will_move.length} student(s).${overflowMessage}`,
      );
      setPromotionConfirmOpen(false);
      setIsPromotionModalOpen(false);
      await loadData();
    } catch (err) {
      setPromotionError(err instanceof Error ? err.message : 'Class promotion failed.');
      setPromotionConfirmOpen(false);
    } finally {
      setPromotionLoading(false);
    }
  };

  const toggleStudentSelection = (id: number) => {
    setBulkStudentIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const toggleEnrollmentSelection = (id: number) => {
    setSelectedEnrollmentIds((previous) =>
      previous.includes(id) ? previous.filter((selectedId) => selectedId !== id) : [...previous, id]
    );
  };

  const filteredBulkStudents =
    lookups?.students.filter((student) => {
      const targetClass = lookups.classes.find((classItem) => classItem.id === bulkClassId);
      const sameSchool = !targetClass || student.school_id === targetClass.school_id;
      const matchesSearch = !bulkSearch
        || student.full_name.toLowerCase().includes(bulkSearch.toLowerCase())
        || student.admission_number.toLowerCase().includes(bulkSearch.toLowerCase());
      return sameSchool && matchesSearch;
    }) || [];

  const singleClass = lookups?.classes.find((classItem) => classItem.id === singleClassId);
  const singleStudents = lookups?.students.filter(
    (student) => !singleClass || student.school_id === singleClass.school_id,
  ) || [];
  const editClasses = lookups?.classes.filter(
    (classItem) => classItem.school_id === editingEnrollment?.school_id,
  ) || [];
  const promotionSourceClass = lookups?.classes.find(
    (classItem) => classItem.id === promotionSourceClassId,
  );
  const promotionTargetClasses = lookups?.classes.filter((classItem) => {
    if (!promotionSourceClass || classItem.id === promotionSourceClass.id) return false;
    if (classItem.school_id !== promotionSourceClass.school_id) return false;
    if (
      promotionSourceClass.academic_year_start_date
      && classItem.academic_year_start_date
    ) {
      return classItem.academic_year_start_date > promotionSourceClass.academic_year_start_date;
    }
    if (
      promotionSourceClass.academic_year_id !== undefined
      && classItem.academic_year_id !== undefined
    ) {
      return classItem.academic_year_id !== promotionSourceClass.academic_year_id;
    }
    return classItem.academic_year_name !== promotionSourceClass.academic_year_name;
  }) || [];
  const promotionTargetClass = lookups?.classes.find(
    (classItem) => classItem.id === promotionTargetClassId,
  );
  const schoolName = (schoolId: number | null) =>
    lookups?.schools?.find((school) => school.id === schoolId)?.name;

  const columns: Column<StudentEnrollment>[] = [
    {
      id: 'selection',
      header: 'Select',
      align: 'center',
      accessor: (row) => (
        <input
          type="checkbox"
          aria-label={`Select enrollment for ${row.student_name}`}
          checked={selectedEnrollmentIds.includes(row.id)}
          onChange={() => toggleEnrollmentSelection(row.id)}
        />
      ),
    },
    {
      id: 'student_info',
      header: 'Student & Admission',
      sortable: true,
      sortValue: (row) => row.student_name,
      accessor: (row) => (
        <div>
          <div className="core-type--weight-bold core-text--dark">{row.student_name}</div>
          <code className="core-type--small core-text--primary">{row.admission_number}</code>
        </div>
      ),
    },
    {
      id: 'gender',
      header: 'Gender',
      align: 'center',
      accessor: (row) => (
        <span className="core-badge core-surface--light core-text--dark core-border">
          {row.gender === 'M' ? 'Male' : row.gender === 'F' ? 'Female' : row.gender || '—'}
        </span>
      ),
    },
    {
      id: 'class_info',
      header: 'Assigned Class & Session',
      sortable: true,
      sortValue: (row) => `${row.class_name} ${row.academic_year_name ?? ''}`,
      accessor: (row) => (
        <div>
          <span className="core-badge core-surface--primary-subtle core-text--primary core-border core-border--primary-subtle core-space--margin-end-1">
            <AppIcon name="building" className="core-space--margin-end-1" />
            {row.class_name}
          </span>
          {row.academic_year_name && (
            <span className="core-type--small core-text--secondary">({row.academic_year_name})</span>
          )}
        </div>
      ),
    },
    {
      id: 'assigned_meta',
      header: 'Enrollment Details',
      sortable: true,
      sortValue: (row) => row.date_assigned,
      accessor: (row) => (
        <div className="core-type--small core-text--muted">
          <div>
            <AppIcon name="calendarDays" className="core-space--margin-end-1" />
            {row.date_assigned ? new Date(row.date_assigned).toLocaleDateString() : '—'}
          </div>
          {row.assigned_by_name && <div>By: {row.assigned_by_name}</div>}
        </div>
      ),
    },
    ...(lookups?.schools
      ? [{
          id: 'school',
          header: 'School',
          sortable: true,
          sortValue: (row: StudentEnrollment) =>
            row.school_name || schoolName(row.school_id) || null,
          accessor: (row: StudentEnrollment) =>
            row.school_name || schoolName(row.school_id) || '—',
        }]
      : []),
    {
      id: 'status',
      header: 'Status',
      align: 'center',
      accessor: (row) => (
        <span className={`core-badge ${row.is_active ? 'core-surface--success' : 'core-surface--secondary'}`}>
          {row.is_active ? 'Active' : 'Archived / Transferred'}
        </span>
      ),
    },
    {
      id: 'actions',
      header: 'Actions',
      align: 'right',
      accessor: (row) => (
        <div className="core-display-flex core-layout--justify-end core-layout--gap-1">
          <Button
            variant="outline-primary"
            size="sm"
            onClick={() => openEditModal(row)}
            title="Transfer / Edit Enrollment"
          >
            <AppIcon name="arrowLeftRight" className="core-space--margin-end-1" />
            Transfer
          </Button>
          <Button
            variant="outline-danger"
            size="sm"
            onClick={() => setDeleteTarget(row)}
            title="Remove Enrollment"
          >
            <AppIcon name="trash" />
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div className="enrollment-admin">
      {/* Header */}
      <header className="enrollment-admin__heading">
        <div>
          <p className="enrollment-admin__eyebrow">PEOPLE & ROSTERS</p>
          <div className="core-display-flex core-layout--align-center core-layout--gap-2">
            <h1>Student Class Enrollments</h1>
            <span className="enrollment-admin__record-count">
              {totalCount} Records
            </span>
          </div>
          <p className="enrollment-admin__description">
            Assign students to class cohorts, manage class transfers, and track active student rosters.
          </p>
        </div>

        <div className="enrollment-admin__actions">
          <Button variant="outline-primary" size="sm" onClick={openPromotionModal}>
            <AppIcon name="arrowUp" className="core-space--margin-end-1" />
            Promote class
          </Button>
          <Button variant="outline-primary" size="sm" onClick={openBulkModal}>
            <AppIcon name="usersRound" className="core-space--margin-end-1" />
            Bulk Enroll
          </Button>
          <Button variant="primary" size="sm" onClick={openSingleModal}>
            <AppIcon name="userPlus" className="core-space--margin-end-1" />
            Enroll Student
          </Button>
          {selectedEnrollmentIds.length > 0 && (
            <Button variant="outline-danger" size="sm" onClick={() => setBulkDeleteOpen(true)}>
              Remove selected ({selectedEnrollmentIds.length})
            </Button>
          )}
        </div>
      </header>

      {/* Notifications */}
      {successMessage && (
        <Alert
          variant="success"
          dismissible
          onDismiss={() => setSuccessMessage(null)}
          className="core-space--margin-bottom-4"
        >
          {successMessage}
        </Alert>
      )}

      {error && (
        <Alert
          variant="danger"
          dismissible
          onDismiss={() => setError(null)}
          className="core-space--margin-bottom-4"
        >
          {error}
        </Alert>
      )}

      {/* Filter Toolbar */}
      <section className="enrollment-admin__toolbar" aria-label="Enrollment filters">
          <div className="enrollment-admin__filters">
            {lookups?.schools && (
              <label className="enrollment-admin__filter" htmlFor="filter-school">
                School
                <select
                  id="filter-school"
                  className="core-field__select core-field__select--sm"
                  value={selectedSchoolId}
                  onChange={(event) => {
                    setSelectedSchoolId(event.target.value === 'all' ? 'all' : Number(event.target.value));
                    setSelectedClassId('all');
                    setSelectedStudentId('all');
                    setSelectedEnrollmentIds([]);
                    setPage(1);
                  }}
                >
                  <option value="all">All schools</option>
                  {lookups.schools.map((school) => (
                    <option key={school.id} value={school.id}>{school.name}</option>
                  ))}
                </select>
              </label>
            )}
            {/* Class Filter */}
            <label className="enrollment-admin__filter" htmlFor="filter-class">
                Class
              <select
                id="filter-class"
                className="core-field__select core-field__select--sm"
                value={selectedClassId}
                onChange={(e) => {
                  setSelectedClassId(e.target.value === 'all' ? 'all' : Number(e.target.value));
                  setPage(1);
                }}
              >
                <option value="all">All Classes</option>
                {lookups?.classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}{schoolName(c.school_id) ? ` — ${schoolName(c.school_id)}` : ''} ({c.current_students}/{c.maximum_students})
                  </option>
                ))}
              </select>
            </label>

            <label className="enrollment-admin__filter" htmlFor="filter-student">
              Student
              <select
                id="filter-student"
                className="core-field__select core-field__select--sm"
                value={selectedStudentId}
                onChange={(event) => {
                  setSelectedStudentId(event.target.value === 'all' ? 'all' : Number(event.target.value));
                  setSelectedEnrollmentIds([]);
                  setPage(1);
                }}
              >
                <option value="all">All students</option>
                {lookups?.students.map((student) => (
                  <option key={student.id} value={student.id}>
                    {student.full_name}{schoolName(student.school_id) ? ` — ${schoolName(student.school_id)}` : ''}
                  </option>
                ))}
              </select>
            </label>

            {/* Status Filter */}
            <div className="enrollment-admin__status-filter">
              <span className="core-type--small core-type--weight-semibold core-text--secondary">Status:</span>
              <div className="core-button-group core-button-group--sm" role="group">
                <button
                  type="button"
                  className={`core-button ${activeFilter === 'true' ? 'core-button--primary' : 'core-button--outline-secondary'}`}
                  onClick={() => {
                    setActiveFilter('true');
                    setPage(1);
                  }}
                >
                  Active Only
                </button>
                <button
                  type="button"
                  className={`core-button ${activeFilter === 'false' ? 'core-button--primary' : 'core-button--outline-secondary'}`}
                  onClick={() => {
                    setActiveFilter('false');
                    setPage(1);
                  }}
                >
                  Inactive / Past
                </button>
                <button
                  type="button"
                  className={`core-button ${activeFilter === 'all' ? 'core-button--primary' : 'core-button--outline-secondary'}`}
                  onClick={() => {
                    setActiveFilter('all');
                    setPage(1);
                  }}
                >
                  All
                </button>
              </div>
            </div>
          </div>

          <Button
            variant="outline-secondary"
            size="sm"
            onClick={loadData}
            loading={loading}
          >
            <AppIcon name="refresh" className="core-space--margin-end-1" />
            Refresh
          </Button>
      </section>

      {/* Enrollments Table */}
      <div className="core-card core-shadow--sm core-border--none">
        <div className="core-card__body core-space--padding-0">
          <DataTable
            data={enrollments}
            columns={columns}
            keyExtractor={(row) => row.id}
            loading={loading}
            emptyTitle="No student enrollments found."
            searchPlaceholder="Search enrollments by student name, admission number, or class..."
            onSearchChange={(query) => {
              setSearch(query);
              setPage(1);
            }}
            onPageSizeChange={(nextPageSize) => {
              setPageSize(nextPageSize);
              setPage(1);
            }}
            defaultPageSize={pageSize}
            hidePagination
          />
          <div className="data-table__pagination-bar core-space--padding-3">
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

      <SideDrawer
        isOpen={isPromotionModalOpen}
        onClose={() => {
          if (!promotionLoading) setIsPromotionModalOpen(false);
        }}
        title="Promote class to a new academic year"
        closeDisabled={promotionLoading}
        footer={
          <div className="core-display-flex core-layout--justify-end core-layout--gap-2 core-size--width-full">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setIsPromotionModalOpen(false)}
              disabled={promotionLoading}
            >
              Cancel
            </Button>
            <Button
              variant="outline-primary"
              size="sm"
              onClick={handlePromotionPreview}
              loading={promotionLoading}
              disabled={!promotionSourceClassId || !promotionTargetClassId}
            >
              {promotionPreview ? 'Update preview' : 'Preview promotion'}
            </Button>
            {promotionPreview && (
              <Button
                variant="primary"
                size="sm"
                onClick={() => setPromotionConfirmOpen(true)}
                disabled={
                  !hasCurrentPromotionPreview
                  || promotionPreview.will_move.length === 0
                  || promotionLoading
                }
              >
                Confirm promotion
              </Button>
            )}
          </div>
        }
      >
        {promotionError && (
          <Alert variant="danger" className="core-space--margin-bottom-3">
            {promotionError}
          </Alert>
        )}

        <div className="core-space--margin-bottom-3">
          <label
            htmlFor="promotion-source-class"
            className="core-field__label core-type--small core-type--weight-semibold"
          >
            Source class
          </label>
          <select
            id="promotion-source-class"
            className="core-field__select"
            value={promotionSourceClassId}
            onChange={(event) => {
              setPromotionSourceClassId(event.target.value ? Number(event.target.value) : '');
              setPromotionTargetClassId('');
              setPromotionExcludeStudentIds([]);
              setPromotionPreview(null);
              setPromotionPreviewKey(null);
            }}
          >
            <option value="">-- Choose source class --</option>
            {lookups?.classes.map((classItem) => (
              <option key={classItem.id} value={classItem.id}>
                {classItem.name} ({classItem.academic_year_name})
                {schoolName(classItem.school_id) ? ` — ${schoolName(classItem.school_id)}` : ''}
              </option>
            ))}
          </select>
        </div>

        <div className="core-space--margin-bottom-3">
          <label
            htmlFor="promotion-target-class"
            className="core-field__label core-type--small core-type--weight-semibold"
          >
            Target class in a later year
          </label>
          <select
            id="promotion-target-class"
            className="core-field__select"
            value={promotionTargetClassId}
            onChange={(event) => {
              setPromotionTargetClassId(event.target.value ? Number(event.target.value) : '');
              setPromotionPreview(null);
              setPromotionPreviewKey(null);
            }}
            disabled={!promotionSourceClass}
          >
            <option value="">-- Choose target class --</option>
            {promotionTargetClasses.map((classItem) => (
              <option key={classItem.id} value={classItem.id}>
                {classItem.name} ({classItem.academic_year_name}) — {classItem.current_students}/{classItem.maximum_students}
              </option>
            ))}
          </select>
        </div>

        {promotionPreview && (
          <section aria-label="Promotion preview" className="core-space--margin-top-4">
            <h2 className="core-type--heading-5">Preview</h2>
            <p>
              {promotionPreview.will_move.length} student(s) can be promoted to{' '}
              <strong>{promotionTargetClass?.name}</strong>.
            </p>
            {!hasCurrentPromotionPreview && (
              <Alert variant="warning">
                The selections changed. Update the preview before confirming.
              </Alert>
            )}

            {promotionPreview.will_move.length > 0 && (
              <div className="core-space--margin-bottom-3">
                <h3 className="core-type--small core-type--weight-semibold">
                  Students to promote
                </h3>
                <ul className="core-space--padding-start-4">
                  {promotionPreview.will_move.map((student) => (
                    <li key={student.id} className="core-space--margin-bottom-2">
                      <span>{student.full_name} ({student.admission_number})</span>
                      <label className="core-display-flex core-layout--align-center core-layout--gap-1 core-type--small">
                        <input
                          type="checkbox"
                          aria-label={`Mark ${student.full_name} as a repeater`}
                          checked={promotionExcludeStudentIds.includes(student.id)}
                          onChange={() => {
                            setPromotionExcludeStudentIds((previous) =>
                              previous.includes(student.id)
                                ? previous.filter((id) => id !== student.id)
                                : [...previous, student.id],
                            );
                          }}
                        />
                        Exclude as repeater
                      </label>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {promotionPreview.skipped.length > 0 && (
              <div className="core-space--margin-bottom-3">
                <h3 className="core-type--small core-type--weight-semibold">Skipped</h3>
                <ul className="core-space--padding-start-4">
                  {promotionPreview.skipped.map(({ student, reason }) => (
                    <li key={student.id}>
                      {student.full_name}: {reason}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {promotionPreview.capacity_overflow.length > 0 && (
              <div>
                <h3 className="core-type--small core-type--weight-semibold">
                  Capacity overflow ({promotionPreview.capacity_overflow.length})
                </h3>
                <ul className="core-space--padding-start-4">
                  {promotionPreview.capacity_overflow.map((student) => (
                    <li key={student.id}>
                      {student.full_name} ({student.admission_number})
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>
        )}
      </SideDrawer>

      <ConfirmDialog
        isOpen={promotionConfirmOpen}
        onClose={() => setPromotionConfirmOpen(false)}
        onConfirm={handlePromotionConfirm}
        title="Confirm class promotion"
        message={
          <div>
            Promote <strong>{promotionPreview?.will_move.length || 0}</strong> student(s)
            from <strong>{promotionSourceClass?.name}</strong> to{' '}
            <strong>{promotionTargetClass?.name}</strong>?
            <p className="core-text--muted core-type--small core-space--margin-top-2 core-space--margin-bottom-0">
              Previous enrollments will be deactivated and retained as history.
            </p>
          </div>
        }
        confirmLabel="Promote students"
        confirmVariant="primary"
        loading={promotionLoading}
      />

      <SideDrawer
        isOpen={isSingleModalOpen}
        onClose={() => setIsSingleModalOpen(false)}
        title="Enroll Student in Class"
        closeDisabled={singleSubmitting}
        footer={
          <div className="core-display-flex core-layout--justify-end core-layout--gap-2 core-size--width-full">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setIsSingleModalOpen(false)}
              disabled={singleSubmitting}
            >
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={handleSingleSubmit}
              loading={singleSubmitting}
            >
              Enroll Student
            </Button>
          </div>
        }
      >
        <form onSubmit={handleSingleSubmit}>
          {singleError && (
            <Alert variant="danger" className="core-space--margin-bottom-3">
              {singleError}
            </Alert>
          )}

          <div className="core-space--margin-bottom-3">
            <label htmlFor="single-student" className="core-field__label core-type--small core-type--weight-semibold">
              Select Student <span className="core-text--danger">*</span>
            </label>
            <select
              id="single-student"
              className="core-field__select"
              value={singleStudentId}
              onChange={(e) =>
                setSingleStudentId(e.target.value ? Number(e.target.value) : '')
              }
              required
            >
              <option value="">-- Choose Student --</option>
              {singleStudents.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.admission_number} - {s.full_name}{' '}
                  {schoolName(s.school_id) ? `— ${schoolName(s.school_id)} ` : ''}
                  {s.current_class ? `(Currently in ${s.current_class})` : '(Unassigned)'}
                </option>
              ))}
            </select>
          </div>

          <div className="core-space--margin-bottom-3">
            <label htmlFor="single-class" className="core-field__label core-type--small core-type--weight-semibold">
              Target Class Cohort <span className="core-text--danger">*</span>
            </label>
            <select
              id="single-class"
              className="core-field__select"
              value={singleClassId}
              onChange={(e) => {
                const nextClassId = e.target.value ? Number(e.target.value) : '';
                setSingleClassId(nextClassId);
                const nextClass = lookups?.classes.find((classItem) => classItem.id === nextClassId);
                const selectedStudent = lookups?.students.find((student) => student.id === singleStudentId);
                if (nextClass && selectedStudent && selectedStudent.school_id !== nextClass.school_id) {
                  setSingleStudentId('');
                }
              }}
              required
            >
              <option value="">-- Choose Target Class --</option>
              {lookups?.classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}{schoolName(c.school_id) ? ` — ${schoolName(c.school_id)}` : ''} — {c.current_students}/{c.maximum_students} students{' '}
                  {c.is_full ? '(Full)' : ''}
                </option>
              ))}
            </select>
            <div className="core-field__helper">
              Enrolling into a new class automatically deactivates previous cohort assignments.
            </div>
          </div>
        </form>
      </SideDrawer>

      <SideDrawer
        isOpen={isBulkModalOpen}
        onClose={() => setIsBulkModalOpen(false)}
        title="Bulk Enroll Students"
        closeDisabled={bulkSubmitting}
        footer={
          <div className="side-drawer__actions">
            <span className="core-type--small core-text--muted">
              {bulkStudentIds.length} student(s) selected
            </span>
            <div className="core-display-flex core-layout--gap-2">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setIsBulkModalOpen(false)}
                disabled={bulkSubmitting}
              >
                Cancel
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={handleBulkSubmit}
                loading={bulkSubmitting}
                disabled={bulkStudentIds.length === 0}
              >
                Enroll Selected ({bulkStudentIds.length})
              </Button>
            </div>
          </div>
        }
      >
        <form onSubmit={handleBulkSubmit}>
          {bulkError && (
            <Alert variant="danger" className="core-space--margin-bottom-3">
              {bulkError}
            </Alert>
          )}

          <div className="core-space--margin-bottom-3">
            <label htmlFor="bulk-class" className="core-field__label core-type--small core-type--weight-semibold">
              Target Class Cohort <span className="core-text--danger">*</span>
            </label>
            <select
              id="bulk-class"
              className="core-field__select"
              value={bulkClassId}
              onChange={(e) => {
                setBulkClassId(e.target.value ? Number(e.target.value) : '');
                setBulkStudentIds([]);
              }}
              required
            >
              <option value="">-- Choose Target Class --</option>
              {lookups?.classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}{schoolName(c.school_id) ? ` — ${schoolName(c.school_id)}` : ''} — {c.current_students}/{c.maximum_students} students{' '}
                  {c.is_full ? '(Full)' : ''}
                </option>
              ))}
            </select>
          </div>

          <div className="core-space--margin-bottom-2 core-display-flex core-layout--justify-between core-layout--align-center">
            <label htmlFor="bulk-search-student" className="core-field__label core-type--small core-type--weight-semibold core-space--margin-bottom-0">
              Select Students to Enroll:
            </label>
            <input
              id="bulk-search-student"
              type="text"
              className="core-field__input core-field__input--sm"
              style={{ width: '220px' }}
              placeholder="Search students..."
              value={bulkSearch}
              onChange={(e) => setBulkSearch(e.target.value)}
            />
          </div>

          <div className="enrollment-admin__bulk-student-list core-border core-radius core-space--padding-2">
            {filteredBulkStudents.map((s) => {
              const isChecked = bulkStudentIds.includes(s.id);
              return (
                <div
                  key={s.id}
                  className={`core-field__check core-space--padding-y-1 core-space--padding-x-3 core-display-flex core-layout--align-center core-layout--gap-2 core-radius ${
                    isChecked ? 'core-surface--primary-subtle' : ''
                  }`}
                >
                  <input
                    type="checkbox"
                    className="core-field__check-input"
                    aria-label={`Select ${s.full_name}`}
                    checked={isChecked}
                    onChange={() => toggleStudentSelection(s.id)}
                  />
                  <div className="core-layout--grow">
                    <span className="core-type--weight-semibold core-text--dark">{s.full_name}</span>{' '}
                    <code className="core-type--small core-text--muted">{s.admission_number}</code>
                  </div>
                  {s.current_class ? (
                    <span className="core-badge core-surface--light core-text--dark core-border core-type--small">
                      In {s.current_class}
                    </span>
                  ) : (
                    <span className="core-badge core-surface--success-subtle core-text--success core-type--small">Unassigned</span>
                  )}
                </div>
              );
            })}
            {filteredBulkStudents.length === 0 && (
              <div className="core-text--center core-space--padding-y-3 core-text--muted core-type--small">No students found.</div>
            )}
          </div>
        </form>
      </SideDrawer>

      <SideDrawer
        isOpen={isEditModalOpen}
        onClose={() => setIsEditModalOpen(false)}
        title={`Transfer ${editingEnrollment?.student_name}`}
        closeDisabled={editSubmitting}
        footer={
          <div className="core-display-flex core-layout--justify-end core-layout--gap-2 core-size--width-full">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setIsEditModalOpen(false)}
              disabled={editSubmitting}
            >
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={handleEditSubmit}
              loading={editSubmitting}
            >
              Save Changes
            </Button>
          </div>
        }
      >
        {editingEnrollment && (
          <dl className="enrollment-admin__drawer-summary">
            <div>
              <dt>Admission number</dt>
              <dd>{editingEnrollment.admission_number}</dd>
            </div>
            <div>
              <dt>Current class</dt>
              <dd>{editingEnrollment.class_name}</dd>
            </div>
            <div>
              <dt>Academic year</dt>
              <dd>{editingEnrollment.academic_year_name || '—'}</dd>
            </div>
            <div>
              <dt>Enrollment date</dt>
              <dd>{editingEnrollment.date_assigned ? new Date(editingEnrollment.date_assigned).toLocaleDateString() : '—'}</dd>
            </div>
          </dl>
        )}
        <form onSubmit={handleEditSubmit}>
          {editError && (
            <Alert variant="danger" className="core-space--margin-bottom-3">
              {editError}
            </Alert>
          )}

          <div className="core-space--margin-bottom-3">
            <label htmlFor="transfer-class" className="core-field__label core-type--small core-type--weight-semibold">
              Transfer to Class <span className="core-text--danger">*</span>
            </label>
            <select
              id="transfer-class"
              className="core-field__select"
              value={transferClassId}
              onChange={(e) =>
                setTransferClassId(e.target.value ? Number(e.target.value) : '')
              }
              disabled={!transferActive}
              required
            >
              {editClasses.map((c) => (
                <option key={c.id} value={c.id} disabled={c.is_full && c.id !== editingEnrollment?.assigned_class_id}>
                  {c.name}{schoolName(c.school_id) ? ` — ${schoolName(c.school_id)}` : ''} — {c.current_students}/{c.maximum_students} students{' '}
                  {c.is_full && c.id !== editingEnrollment?.assigned_class_id ? '(Full)' : ''}
                </option>
              ))}
            </select>
          </div>

          <div className="core-field__check core-field__switch core-space--margin-bottom-2">
            <input
              id="transfer-active"
              className="core-field__check-input"
              type="checkbox"
              role="switch"
              checked={transferActive}
              onChange={(e) => setTransferActive(e.target.checked)}
            />
            <label className="core-field__check-label core-type--small core-type--weight-semibold" htmlFor="transfer-active">
              Active Enrollment Status
            </label>
          </div>
        </form>
      </SideDrawer>

      {/* Delete Confirmation */}
      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDeleteConfirm}
        title="Remove Student Enrollment"
        message={
          <div>
            Remove enrollment of <strong>{deleteTarget?.student_name}</strong> from class{' '}
            <strong>{deleteTarget?.class_name}</strong>?
            <p className="core-text--muted core-type--small core-space--margin-top-2 core-space--margin-bottom-0">
              The student will no longer be listed in this cohort and will lose class-specific quiz access.
            </p>
          </div>
        }
        confirmLabel="Remove Enrollment"
        confirmVariant="danger"
        loading={deleteLoading}
      />

      <ConfirmDialog
        isOpen={bulkDeleteOpen}
        onClose={() => setBulkDeleteOpen(false)}
        onConfirm={handleBulkDeleteConfirm}
        title="Remove selected enrollments"
        message={`Remove ${selectedEnrollmentIds.length} selected enrollment record(s)? Student profiles and past academic records will remain.`}
        confirmLabel="Remove selected"
        confirmVariant="danger"
        loading={bulkDeleteLoading}
      />
    </div>
  );
};
