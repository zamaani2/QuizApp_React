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
});
