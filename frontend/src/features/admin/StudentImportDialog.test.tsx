import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { StudentImportDialog } from './StudentImportDialog';

const previewStudentImport = vi.fn();
const bulkImportStudents = vi.fn();

vi.mock('../../api/admin', () => ({
  previewStudentImport: (...args: unknown[]) => previewStudentImport(...args),
  bulkImportStudents: (...args: unknown[]) => bulkImportStudents(...args),
}));

describe('StudentImportDialog', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('shows dry-run errors before confirming the import', async () => {
    previewStudentImport.mockResolvedValue({
      headers: ['full_name', 'gender'],
      preview_rows: [{ full_name: 'A Student', gender: 'F' }],
    });
    bulkImportStudents
      .mockResolvedValueOnce({
        success: true,
        dry_run: true,
        complete: false,
        partial_success: false,
        imported: 0,
        assigned_to_class: 0,
        valid_count: 1,
        admission_numbers: [],
        errors: ['Row 3: date_of_birth: Enter a valid date.'],
        message: 'Validated 1 student(s).',
      })
      .mockResolvedValueOnce({
        success: true,
        complete: true,
        partial_success: false,
        imported: 1,
        assigned_to_class: 0,
        admission_numbers: ['ST-2612345'],
        errors: [],
        message: 'Imported 1 student(s).',
      });
    const onImported = vi.fn();

    render(
      <StudentImportDialog
        isOpen
        onClose={vi.fn()}
        onImported={onImported}
        lookups={null}
      />
    );

    fireEvent.change(screen.getByLabelText(/Student data file/), {
      target: {
        files: [new File(['full_name,gender\\nA Student,F'], 'students.csv', { type: 'text/csv' })],
      },
    });
    await waitFor(() => expect(screen.getByText('Map file columns')).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: 'Validate import' }));

    expect(await screen.findByText('Row 3: date_of_birth: Enter a valid date.')).toBeInTheDocument();
    expect(bulkImportStudents).toHaveBeenCalledTimes(1);
    expect(bulkImportStudents.mock.calls[0][4]).toBe(true);
    expect(onImported).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Confirm import' }));
    await waitFor(() => expect(onImported).toHaveBeenCalledWith(
      expect.objectContaining({ admission_numbers: ['ST-2612345'] })
    ));
    expect(bulkImportStudents).toHaveBeenCalledTimes(2);
    expect(bulkImportStudents.mock.calls[1][4]).toBe(false);
  });
  it('resumes correctly on TIMEOUT mid-batch without duplicating rows', async () => {
    previewStudentImport.mockResolvedValue({
      headers: ['full_name', 'gender', 'admission_number'],
      preview_rows: [{ full_name: 'Student 1', gender: 'M', admission_number: 'ADM-01' }],
    });

    const file = new File(['full_name,gender\n...'], 'students.csv', { type: 'text/csv' });

    // Call 1: Dry run with 40 rows
    bulkImportStudents
      .mockResolvedValueOnce({
        success: true,
        dry_run: true,
        complete: true,
        partial_success: false,
        imported: 0,
        assigned_to_class: 0,
        valid_count: 40,
        total_rows: 40,
        next_offset: null,
        admission_numbers: [],
        errors: [],
        message: 'Validated 40 student(s).',
      })
      // Call 2: Batch 1 (rows 0-19) succeeds
      .mockResolvedValueOnce({
        success: true,
        dry_run: false,
        complete: true,
        partial_success: false,
        imported: 20,
        assigned_to_class: 0,
        valid_count: 20,
        total_rows: 40,
        next_offset: 20,
        admission_numbers: Array.from({ length: 20 }, (_, i) => `ADM-${i + 1}`),
        errors: [],
        message: 'Imported 20 student(s).',
      })
      // Call 3: Batch 2 (rows 20-39) times out mid-batch
      .mockRejectedValueOnce(
        Object.assign(new Error('The request timed out. Please try again.'), {
          code: 'TIMEOUT',
          status: 0,
        })
      )
      // Call 4: Recovery dry-run checks existing rows in DB.
      // Server committed 10 rows (rows 20-29, which correspond to Row 22 to Row 31 in CSV line numbers)
      .mockResolvedValueOnce({
        success: true,
        dry_run: true,
        complete: false,
        partial_success: false,
        imported: 0,
        assigned_to_class: 0,
        valid_count: 30,
        total_rows: 40,
        next_offset: null,
        admission_numbers: [],
        errors: Array.from({ length: 10 }, (_, i) => `Row ${22 + i}: admission_number: Admission number already exists.`),
        message: 'Validated 30 student(s).',
      })
      // Call 5: Resumed batch at offset 30 (rows 30-39) succeeds
      .mockResolvedValueOnce({
        success: true,
        dry_run: false,
        complete: true,
        partial_success: false,
        imported: 10,
        assigned_to_class: 0,
        valid_count: 10,
        total_rows: 40,
        next_offset: null,
        admission_numbers: Array.from({ length: 10 }, (_, i) => `ADM-${31 + i}`),
        errors: [],
        message: 'Imported 10 student(s).',
      });

    const onImported = vi.fn();

    render(
      <StudentImportDialog
        isOpen
        onClose={vi.fn()}
        onImported={onImported}
        lookups={null}
      />
    );

    fireEvent.change(screen.getByLabelText(/Student data file/), {
      target: { files: [file] },
    });
    await waitFor(() => expect(screen.getByText('Map file columns')).toBeInTheDocument());

    fireEvent.click(screen.getByRole('button', { name: 'Validate import' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Confirm import' })).toBeInTheDocument());

    fireEvent.click(screen.getByRole('button', { name: 'Confirm import' }));

    await waitFor(() => {
      expect(onImported).toHaveBeenCalledWith(
        expect.objectContaining({
          success: true,
          complete: true,
          imported: 40,
          total_rows: 40,
        })
      );
    });

    expect(bulkImportStudents).toHaveBeenCalledTimes(5);
    // Call 1: initial dry run
    expect(bulkImportStudents.mock.calls[0][4]).toBe(true);
    // Call 2: first batch (offset 0, limit 20)
    expect(bulkImportStudents.mock.calls[1][4]).toBe(false);
    expect(bulkImportStudents.mock.calls[1][5]).toBe(0);
    expect(bulkImportStudents.mock.calls[1][6]).toBe(20);
    // Call 3: second batch (offset 20, limit 20) -> timed out
    expect(bulkImportStudents.mock.calls[2][4]).toBe(false);
    expect(bulkImportStudents.mock.calls[2][5]).toBe(20);
    expect(bulkImportStudents.mock.calls[2][6]).toBe(20);
    // Call 4: recovery dry-run check
    expect(bulkImportStudents.mock.calls[3][4]).toBe(true);
    // Call 5: resumed batch from row 30 (offset 30, limit 20) - does not duplicate rows!
    expect(bulkImportStudents.mock.calls[4][4]).toBe(false);
    expect(bulkImportStudents.mock.calls[4][5]).toBe(30);
    expect(bulkImportStudents.mock.calls[4][6]).toBe(20);
  });

  it('does not auto-retry on TIMEOUT if 0 rows from the batch were committed', async () => {
    previewStudentImport.mockResolvedValue({
      headers: ['full_name', 'gender', 'admission_number'],
      preview_rows: [{ full_name: 'Student 1', gender: 'M', admission_number: 'ADM-01' }],
    });

    const file = new File(['full_name,gender\n...'], 'students.csv', { type: 'text/csv' });

    // Call 1: Dry run with 20 rows
    bulkImportStudents
      .mockResolvedValueOnce({
        success: true,
        dry_run: true,
        complete: true,
        partial_success: false,
        imported: 0,
        assigned_to_class: 0,
        valid_count: 20,
        total_rows: 20,
        next_offset: null,
        admission_numbers: [],
        errors: [],
        message: 'Validated 20 student(s).',
      })
      // Call 2: Batch 1 times out
      .mockRejectedValueOnce(
        Object.assign(new Error('The request timed out. Please try again.'), {
          code: 'TIMEOUT',
          status: 0,
        })
      )
      // Call 3: Recovery dry-run shows 0 rows committed (errors empty)
      .mockResolvedValueOnce({
        success: true,
        dry_run: true,
        complete: true,
        partial_success: false,
        imported: 0,
        assigned_to_class: 0,
        valid_count: 20,
        total_rows: 20,
        next_offset: null,
        admission_numbers: [],
        errors: [],
        message: 'Validated 20 student(s).',
      });

    const onImported = vi.fn();

    render(
      <StudentImportDialog
        isOpen
        onClose={vi.fn()}
        onImported={onImported}
        lookups={null}
      />
    );

    fireEvent.change(screen.getByLabelText(/Student data file/), {
      target: { files: [file] },
    });
    await waitFor(() => expect(screen.getByText('Map file columns')).toBeInTheDocument());

    fireEvent.click(screen.getByRole('button', { name: 'Validate import' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Confirm import' })).toBeInTheDocument());

    fireEvent.click(screen.getByRole('button', { name: 'Confirm import' }));

    // Should display timeout error and NOT retry
    expect(await screen.findByText('The request timed out. Please try again.')).toBeInTheDocument();
    expect(bulkImportStudents).toHaveBeenCalledTimes(3);
    expect(onImported).not.toHaveBeenCalled();
  });
});
