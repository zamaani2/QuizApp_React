import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { GradingAttempt } from './GradingAttempt';
import type { GradingAttemptData } from '../../types';

const mockAttemptData: GradingAttemptData = {
  id: 88,
  quiz_id: 12,
  quiz_title: 'Biology Midterm',
  student_name: 'Hermione Granger',
  admission_number: 'STD-002',
  score: 3,
  total_marks: 15,
  responses: [
    {
      id: 101,
      question_text: 'Explain cellular respiration.',
      question_type: 'essay',
      question_marks: 5,
      marks_awarded: 1,
      text_answer: 'It produces ATP.',
      grading_notes: 'Needs detail.',
      is_graded: true,
    },
    {
      id: 102,
      question_text: 'Describe photosynthesis phases.',
      question_type: 'essay',
      question_marks: 5,
      marks_awarded: 2,
      text_answer: 'Light and dark reactions.',
      grading_notes: '',
      is_graded: true,
    },
    {
      id: 103,
      question_text: 'List the kingdoms of life.',
      question_type: 'short_answer',
      question_marks: 5,
      marks_awarded: 0,
      text_answer: 'Animalia, Plantae',
      grading_notes: '',
      is_graded: false,
    },
  ],
};

function mountGradingAttempt(path = '/teacher/grading/88') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/teacher/grading/:attemptId" element={<GradingAttempt />} />
        <Route path="/teacher/grading" element={<div data-testid="grading-queue-page">Queue Page</div>} />
      </Routes>
    </MemoryRouter>
  );
}

describe('GradingAttempt', () => {
  beforeEach(() => {
    vi.spyOn(window, 'confirm').mockReturnValue(false);
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('typing marks on two cards then saving one keeps the other card draft value', async () => {
    const fetchMock = vi.fn().mockImplementation((url: string, options?: RequestInit) => {
      if (url.includes('/api/v1/teacher/responses/101/grade/') && options?.method === 'POST') {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({
            success: true,
            message: 'Response 101 graded.',
            marks_awarded: 4,
          }),
        });
      }
      return Promise.resolve({
        ok: true,
        status: 200,
        json: async () => mockAttemptData,
      });
    });
    global.fetch = fetchMock as typeof fetch;

    mountGradingAttempt();
    expect(await screen.findByText('Hermione Granger')).toBeInTheDocument();

    const marksInput1 = screen.getByLabelText('Marks (maximum 5)', { selector: '#marks-101' }) as HTMLInputElement;
    const marksInput2 = screen.getByLabelText('Marks (maximum 5)', { selector: '#marks-102' }) as HTMLInputElement;

    expect(marksInput1).toHaveValue(1);
    expect(marksInput2).toHaveValue(2);

    // Type marks on two cards
    fireEvent.change(marksInput1, { target: { value: '4' } });
    fireEvent.change(marksInput2, { target: { value: '5' } });

    expect(marksInput1).toHaveValue(4);
    expect(marksInput2).toHaveValue(5);

    // Save only card 1
    const saveButtons = screen.getAllByRole('button', { name: 'Update grade' });
    fireEvent.click(saveButtons[0]);

    expect(await screen.findByText('Response 101 graded.')).toBeInTheDocument();

    // Card 1 has updated value and Card 2 still retains its draft value '5'
    expect(marksInput1).toHaveValue(4);
    expect(marksInput2).toHaveValue(5);
  });

  it('bulk save sends only changed rows', async () => {
    let bulkRequestBody: { grades: Array<{ response_id: number; marks_awarded: number; grading_notes: string }> } | null = null;

    const fetchMock = vi.fn().mockImplementation((url: string, options?: RequestInit) => {
      if (url.includes('/api/v1/teacher/grading/88/bulk/') && options?.method === 'POST') {
        bulkRequestBody = JSON.parse(String(options.body));
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({
            success: true,
            message: '2 response(s) graded successfully.',
            graded_count: 2,
            errors: [],
            all_graded: false,
          }),
        });
      }
      return Promise.resolve({
        ok: true,
        status: 200,
        json: async () => mockAttemptData,
      });
    });
    global.fetch = fetchMock as typeof fetch;

    mountGradingAttempt();
    expect(await screen.findByText('Hermione Granger')).toBeInTheDocument();

    const marksInput1 = screen.getByLabelText('Marks (maximum 5)', { selector: '#marks-101' });
    const marksInput2 = screen.getByLabelText('Marks (maximum 5)', { selector: '#marks-102' });
    // Card 3 (#marks-103) is left untouched

    fireEvent.change(marksInput1, { target: { value: '4.5' } });
    fireEvent.change(marksInput2, { target: { value: '3' } });

    const saveAllButtons = screen.getAllByRole('button', { name: 'Save all changes' });
    fireEvent.click(saveAllButtons[0]);

    await waitFor(() => expect(bulkRequestBody).not.toBeNull());

    // Only responses 101 and 102 should be in the payload, not 103
    expect(bulkRequestBody!.grades).toHaveLength(2);
    expect(bulkRequestBody!.grades.map((g) => g.response_id)).toEqual([101, 102]);
    expect(bulkRequestBody!.grades).toEqual([
      { response_id: 101, marks_awarded: 4.5, grading_notes: 'Needs detail.' },
      { response_id: 102, marks_awarded: 3, grading_notes: '' },
    ]);
  });

  it('shows per-row errors when bulk save returns error messages', async () => {
    const fetchMock = vi.fn().mockImplementation((url: string, options?: RequestInit) => {
      if (url.includes('/api/v1/teacher/grading/88/bulk/') && options?.method === 'POST') {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({
            success: true,
            message: '1 error(s) occurred.',
            graded_count: 1,
            errors: ['Response 102: Marks cannot exceed maximum marks (5).'],
            all_graded: false,
          }),
        });
      }
      return Promise.resolve({
        ok: true,
        status: 200,
        json: async () => mockAttemptData,
      });
    });
    global.fetch = fetchMock as typeof fetch;

    mountGradingAttempt();
    expect(await screen.findByText('Hermione Granger')).toBeInTheDocument();

    const marksInput1 = screen.getByLabelText('Marks (maximum 5)', { selector: '#marks-101' });
    const marksInput2 = screen.getByLabelText('Marks (maximum 5)', { selector: '#marks-102' });

    fireEvent.change(marksInput1, { target: { value: '4' } });
    fireEvent.change(marksInput2, { target: { value: '6' } });

    const saveAllButtons = screen.getAllByRole('button', { name: 'Save all changes' });
    fireEvent.click(saveAllButtons[0]);

    expect(await screen.findByText('Marks cannot exceed maximum marks (5).')).toBeInTheDocument();
  });

  it('warns on navigation with unsaved marks', async () => {
    const fetchMock = vi.fn().mockImplementation(() => {
      return Promise.resolve({
        ok: true,
        status: 200,
        json: async () => mockAttemptData,
      });
    });
    global.fetch = fetchMock as typeof fetch;

    mountGradingAttempt();
    expect(await screen.findByText('Hermione Granger')).toBeInTheDocument();

    const marksInput = screen.getByLabelText('Marks (maximum 5)', { selector: '#marks-101' });
    fireEvent.change(marksInput, { target: { value: '4' } });

    // Click link back to queue
    fireEvent.click(screen.getByRole('link', { name: /Back to grading queue/ }));

    expect(window.confirm).toHaveBeenCalledWith('You have unsaved changes. Leave without saving?');
    expect(screen.queryByTestId('grading-queue-page')).not.toBeInTheDocument();
  });

  it('saves and navigates to the next ungraded attempt in queue order', async () => {
    const user = userEvent.setup();
    let bulkSaved = false;

    const fetchMock = vi.fn().mockImplementation((url: string, options?: RequestInit) => {
      if (url.includes('/api/v1/teacher/grading/88/bulk/') && options?.method === 'POST') {
        bulkSaved = true;
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({
            success: true,
            message: 'All graded.',
            graded_count: 1,
            errors: [],
            all_graded: true,
          }),
        });
      }
      if (url.includes('/api/v1/teacher/grading/?include_graded=1') || url === '/api/v1/teacher/grading/') {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({
            count: 2,
            results: [
              {
                id: 88,
                quiz_id: 12,
                quiz_title: 'Biology Midterm',
                student_name: 'Hermione Granger',
                admission_number: 'STD-002',
                class_name: 'Form 4A',
                submitted_at: '2026-11-19T08:00:00Z',
                ungraded_responses_count: 0,
                is_graded: true,
              },
              {
                id: 89,
                quiz_id: 12,
                quiz_title: 'Biology Midterm',
                student_name: 'Ron Weasley',
                admission_number: 'STD-003',
                class_name: 'Form 4A',
                submitted_at: '2026-11-19T08:05:00Z',
                ungraded_responses_count: 2,
                is_graded: false,
              },
            ],
          }),
        });
      }
      if (url.includes('/api/v1/teacher/grading/89/')) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({
            ...mockAttemptData,
            id: 89,
            student_name: 'Ron Weasley',
          }),
        });
      }
      return Promise.resolve({
        ok: true,
        status: 200,
        json: async () => mockAttemptData,
      });
    });
    global.fetch = fetchMock as typeof fetch;

    mountGradingAttempt();
    expect(await screen.findByText('Hermione Granger')).toBeInTheDocument();

    const marksInput = screen.getByLabelText('Marks (maximum 5)', { selector: '#marks-101' });
    await user.clear(marksInput);
    await user.type(marksInput, '5');

    const nextButtons = screen.getAllByRole('button', { name: 'Save and next ungraded attempt' });
    await user.click(nextButtons[0]);

    await waitFor(() => expect(bulkSaved).toBe(true));
    expect(await screen.findByText('Ron Weasley')).toBeInTheDocument();
  });
});
