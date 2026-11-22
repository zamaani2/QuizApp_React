import { useEffect, useState, type ChangeEvent, type FC, type FormEvent } from 'react';
import { Alert } from '../../components/common/Alert';
import { Button } from '../../components/common/Button';
import { Modal } from '../../components/common/Modal';
import type { StructureLookups } from '../../types';
import { bulkImportStudents, previewStudentImport, type StudentImportResult } from '../../api/admin';

export const STUDENT_IMPORT_BATCH_SIZE = 20;

function isTimeoutError(error: unknown): boolean {
  if (error && typeof error === 'object') {
    const err = error as {
      code?: string;
      status?: number;
      name?: string;
      message?: string;
      data?: { code?: string };
    };
    if (err.code === 'TIMEOUT' || err.data?.code === 'TIMEOUT' || err.status === 0) return true;
    if (err.name === 'TimeoutError' || err.name === 'AbortError') return true;
    if (
      typeof err.message === 'string' &&
      (err.message.toLowerCase().includes('timed out') || err.message.toLowerCase().includes('timeout'))
    ) {
      return true;
    }
  }
  return false;
}

const IMPORT_FIELDS = [
  { id: 'full_name', label: 'Full name', required: true },
  { id: 'gender', label: 'Gender', required: true },
  { id: 'date_of_birth', label: 'Date of birth', required: false },
  { id: 'parent_contact', label: 'Parent contact', required: false },
  { id: 'admission_date', label: 'Admission date', required: false },
  { id: 'email', label: 'Email', required: false },
  { id: 'admission_number', label: 'Admission number', required: false },
] as const;

interface StudentImportDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onImported: (result: StudentImportResult) => void;
  lookups: StructureLookups | null;
  schoolId?: number;
}

export const StudentImportDialog: FC<StudentImportDialogProps> = ({
  isOpen,
  onClose,
  onImported,
  lookups,
  schoolId,
}) => {
  const [file, setFile] = useState<File | null>(null);
  const [headers, setHeaders] = useState<string[]>([]);
  const [previewRows, setPreviewRows] = useState<Array<Record<string, string>>>([]);
  const [mappings, setMappings] = useState<Record<string, string>>({});
  const [classId, setClassId] = useState<number | ''>('');
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [importProgress, setImportProgress] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dryRunResult, setDryRunResult] = useState<StudentImportResult | null>(null);
  const [result, setResult] = useState<StudentImportResult | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setFile(null);
    setHeaders([]);
    setPreviewRows([]);
    setMappings({});
    setClassId('');
    setError(null);
    setImportProgress(null);
    setDryRunResult(null);
    setResult(null);
  }, [isOpen]);

  const currentYear = lookups?.academic_years?.find((year) => year.is_current);
  const currentYearClasses = (lookups?.classes || []).filter(
    (classItem) => classItem.academic_year_id === currentYear?.id
  );

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const selectedFile = event.target.files?.[0] || null;
    setFile(selectedFile);
    setHeaders([]);
    setPreviewRows([]);
    setMappings({});
    setImportProgress(null);
    setDryRunResult(null);
    setResult(null);
    setError(null);
    if (!selectedFile) return;

    setLoadingPreview(true);
    try {
      const response = await previewStudentImport(selectedFile);
      setHeaders(response.headers);
      setPreviewRows(response.preview_rows);
      const normalizedHeaders = new Map(response.headers.map((header) => [header.trim().toLowerCase(), header]));
      setMappings(Object.fromEntries(IMPORT_FIELDS.map((field) => [
        field.id,
        normalizedHeaders.get(field.id.replace(/_/g, ' ')) || normalizedHeaders.get(field.id) || '',
      ])));
    } catch (previewError) {
      setError(previewError instanceof Error ? previewError.message : 'Could not preview this file.');
    } finally {
      setLoadingPreview(false);
    }
  };

  const handleImport = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!file) {
      setError('Choose a CSV or XLSX file first.');
      return;
    }
    const missingMapping = IMPORT_FIELDS.find((field) => field.required && !mappings[field.id]);
    if (missingMapping) {
      setError(`Map the required ${missingMapping.label.toLowerCase()} column before importing.`);
      return;
    }

    setSubmitting(true);
    setError(null);
    setImportProgress(null);
    try {
      const response = await bulkImportStudents(
        file,
        mappings,
        classId === '' ? undefined : classId,
        schoolId,
        true
      );
      setDryRunResult(response);
    } catch (importError) {
      setError(importError instanceof Error ? importError.message : 'Import validation failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmImport = async () => {
    if (!file || !dryRunResult) return;
    setSubmitting(true);
    setError(null);
    let imported = 0;
    let assignedToClass = 0;
    const errors: string[] = [];
    const admissionNumbers: string[] = [];
    const totalRows = dryRunResult.total_rows ?? 0;
    let offset = 0;
    try {
      while (offset < totalRows || (totalRows === 0 && offset === 0)) {
        const batchEnd = totalRows
          ? Math.min(offset + STUDENT_IMPORT_BATCH_SIZE, totalRows)
          : offset + STUDENT_IMPORT_BATCH_SIZE;
        const batchNum = Math.floor(offset / STUDENT_IMPORT_BATCH_SIZE) + 1;
        const totalBatches = totalRows ? Math.ceil(totalRows / STUDENT_IMPORT_BATCH_SIZE) : 1;
        setImportProgress(
          totalRows
            ? `Importing batch ${batchNum} of ${totalBatches} (rows ${offset + 1}-${batchEnd} of ${totalRows})...`
            : 'Finishing import...'
        );

        let response: StudentImportResult;
        try {
          response = await bulkImportStudents(
            file,
            mappings,
            classId === '' ? undefined : classId,
            schoolId,
            false,
            offset,
            STUDENT_IMPORT_BATCH_SIZE
          );
        } catch (batchError) {
          if (isTimeoutError(batchError)) {
            setImportProgress('Request timed out. Checking server for imported rows and resuming...');
            const verification = await bulkImportStudents(
              file,
              mappings,
              classId === '' ? undefined : classId,
              schoolId,
              true
            );

            const initialErrors = new Set(dryRunResult?.errors || []);
            let firstMissingRow = -1;
            let rowsCommittedInBatch = 0;

            for (let i = offset; i < batchEnd; i++) {
              const rowNum = i + 2;
              const rowPrefix = `Row ${rowNum}:`;
              const hasAlreadyExistsNow = (verification.errors || []).some(
                (err) => err.startsWith(rowPrefix) && err.toLowerCase().includes('already exists')
              );
              const hadAlreadyExistsInitially = Array.from(initialErrors).some(
                (err) => err.startsWith(rowPrefix) && err.toLowerCase().includes('already exists')
              );

              if (hasAlreadyExistsNow && !hadAlreadyExistsInitially) {
                rowsCommittedInBatch++;
              } else if (firstMissingRow === -1) {
                firstMissingRow = i;
              }
            }

            if (rowsCommittedInBatch > 0) {
              imported += rowsCommittedInBatch;
              if (firstMissingRow === -1 || firstMissingRow >= batchEnd) {
                offset = batchEnd;
                continue;
              } else {
                offset = firstMissingRow;
                continue;
              }
            } else {
              throw batchError;
            }
          } else {
            throw batchError;
          }
        }

        imported += response.imported;
        assignedToClass += response.assigned_to_class;
        errors.push(...response.errors);
        admissionNumbers.push(...response.admission_numbers);
        if (response.next_offset == null) break;
        offset = response.next_offset;
      }
      const completed: StudentImportResult = {
        success: true,
        dry_run: false,
        complete: errors.length === 0,
        partial_success: imported > 0 && errors.length > 0,
        imported,
        assigned_to_class: assignedToClass,
        valid_count: imported,
        total_rows: totalRows,
        next_offset: null,
        admission_numbers: admissionNumbers,
        errors,
        message: imported
          ? `Imported ${imported} student(s).`
          : 'No students were imported.',
      };
      setResult(completed);
      onImported(completed);
    } catch (importError) {
      const message = importError instanceof Error ? importError.message : 'Import failed.';
      if (imported > 0) {
        const interrupted: StudentImportResult = {
          success: false,
          dry_run: false,
          complete: false,
          partial_success: true,
          imported,
          assigned_to_class: assignedToClass,
          admission_numbers: admissionNumbers,
          errors: [
            ...errors,
            `Import stopped after ${imported} student(s) because of an error: ${message}`,
          ],
          message: `Imported ${imported} student(s) before the import stopped.`,
        };
        setResult(interrupted);
        onImported(interrupted);
      } else {
        setError(message);
      }
    } finally {
      setSubmitting(false);
      setImportProgress(null);
    }
  };

  const downloadAdmissionNumbers = () => {
    if (!result?.admission_numbers.length) return;
    const csv = [
      'admission_number',
      ...result.admission_numbers.map((number) => `"${number.replace(/"/g, '""')}"`),
    ].join('\r\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'student-admission-numbers.csv';
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Import students"
      size="lg"
      footer={result ? (
        <div className="core-modal__actions">
          {result.admission_numbers.length > 0 && (
            <Button variant="secondary" size="sm" onClick={downloadAdmissionNumbers}>
              Download admission numbers CSV
            </Button>
          )}
          <Button variant="primary" size="sm" onClick={onClose}>Close</Button>
        </div>
      ) : (
        <div className="core-modal__actions">
          <Button variant="secondary" size="sm" onClick={onClose} disabled={submitting}>Cancel</Button>
          {dryRunResult ? (
            <Button
              variant="primary"
              size="sm"
              onClick={() => void handleConfirmImport()}
              loading={submitting}
              disabled={submitting || !dryRunResult.valid_count}
            >
              Confirm import
            </Button>
          ) : (
            <Button
              variant="primary"
              size="sm"
              type={headers.length ? 'submit' : 'button'}
              form={headers.length ? 'student-import-form' : undefined}
              onClick={headers.length ? undefined : () => document.getElementById('student-import-file')?.click()}
              loading={submitting || loadingPreview}
              disabled={!file || loadingPreview}
            >
              {headers.length ? 'Validate import' : 'Preview file'}
            </Button>
          )}
        </div>
      )}
    >
      {result ? (
        <div className="student-import-result">
          <Alert variant={result.errors.length ? 'warning' : 'success'} title="Import complete">
            {result.message}
            {result.error_summary && <p className="student-import-result__summary">{result.error_summary}</p>}
          </Alert>
          {result.errors.length > 0 && (
            <ul className="student-import-result__errors">
              {result.errors.map((message, index) => <li key={`${index}-${message}`}>{message}</li>)}
            </ul>
          )}
        </div>
      ) : dryRunResult ? (
        <div className="student-import-result">
            {error && <Alert variant="danger">{error}</Alert>}
            <Alert
              variant={dryRunResult.errors.length ? 'warning' : 'success'}
              title="Review import"
            >
              {dryRunResult.message} Confirm to import the valid rows.
            </Alert>
            {importProgress && <p role="status">{importProgress}</p>}
            {dryRunResult.errors.length > 0 && (
              <ul className="student-import-result__errors">
                {dryRunResult.errors.map((message, index) => <li key={`${index}-${message}`}>{message}</li>)}
              </ul>
            )}
        </div>
      ) : (
        <form id="student-import-form" className="student-import" onSubmit={handleImport}>
          {error && <Alert variant="danger">{error}</Alert>}
          <div className="student-import__downloads">
            <a href="/students/bulk-import/template/">Download CSV template</a>
            <a href="/students/bulk-import/template-xlsx/">Download XLSX template</a>
          </div>
          <label className="core-field">
            <span className="core-field__label">Student data file</span>
            <input id="student-import-file" className="core-input" type="file" accept=".csv,.xlsx" onChange={(event) => void handleFileChange(event)} />
            <span className="core-field__helper">Full name and gender are required. Admission number is generated if omitted, and admission date defaults to today. Other fields are optional. CSV and XLSX files up to 5 MB are accepted.</span>
          </label>
          {headers.length > 0 && (
            <>
              <div className="student-import__mapping">
                <h3>Map file columns</h3>
                <div className="student-import__mapping-grid">
                  {IMPORT_FIELDS.map((field) => (
                    <label className="core-field" key={field.id}>
                      <span className="core-field__label">{field.label}{field.required ? ' *' : ''}</span>
                      <select className="core-select" value={mappings[field.id] || ''} onChange={(event) => {
                        setMappings({ ...mappings, [field.id]: event.target.value });
                        setDryRunResult(null);
                      }}>
                        <option value="">{field.required ? 'Select column' : 'Skip field'}</option>
                        {headers.map((header) => <option key={header} value={header}>{header}</option>)}
                      </select>
                    </label>
                  ))}
                </div>
              </div>
              <label className="core-field">
                <span className="core-field__label">Assign to current-year class (optional)</span>
                <select className="core-select" value={classId} onChange={(event) => {
                  setClassId(event.target.value ? Number(event.target.value) : '');
                  setDryRunResult(null);
                }}>
                  <option value="">Do not assign during import</option>
                  {currentYearClasses.map((classItem) => <option key={classItem.id} value={classItem.id}>{classItem.name}</option>)}
                </select>
              </label>
              <div className="student-import__preview">
                <h3>Preview</h3>
                <div className="student-import__preview-table">
                  <table>
                    <thead><tr>{headers.map((header) => <th key={header}>{header}</th>)}</tr></thead>
                    <tbody>{previewRows.map((row, index) => <tr key={index}>{headers.map((header) => <td key={header}>{row[header] || '—'}</td>)}</tr>)}</tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </form>
      )}
    </Modal>
  );
};