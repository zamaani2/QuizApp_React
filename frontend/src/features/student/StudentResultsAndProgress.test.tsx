import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { StudentAttemptsList } from './StudentAttemptsList';
import { StudentQuizResult } from './StudentQuizResult';
import { studentApi } from '../../api/student';
import type { StudentAttemptsData, StudentQuizResultData } from '../../types/student';

vi.mock('../../api/student', () => ({
  studentApi: {
    getStudentAttempts: vi.fn(),
    getStudentQuizResult: vi.fn(),
  },
}));

describe('S-5: Results and Progress Test Suite', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('StudentAttemptsList (Results Page)', () => {
    const mockAttemptsPayload = {
      total_attempts: 3,
      completed_attempts_count: 2,
      avg_score: 63.5,
      avg_percentage: 64,
      best_percentage: 85,
      attempts: [
        {
          id: 101,
          quiz_id: 1,
          quiz_title: 'Mathematics Final Exam',
          subject_name: 'Mathematics',
          teacher_name: 'Prof. McGonagall',
          score: 85,
          total_marks: 100,
          percentage: 85,
          passing_marks: 50,
          is_passed: true,
          is_submitted: true,
          is_completed: true,
          started_at: '2026-11-01T10:00:00Z',
          submitted_at: '2026-11-01T11:00:00Z',
          results_available: true,
          has_pending_marking: false,
        },
        {
          id: 102,
          quiz_id: 2,
          quiz_title: 'Potions Theory',
          subject_name: 'Potions',
          teacher_name: 'Prof. Snape',
          score: 42,
          total_marks: 100,
          percentage: 42,
          passing_marks: 50,
          is_passed: false,
          is_submitted: true,
          is_completed: true,
          started_at: '2026-11-02T10:00:00Z',
          submitted_at: '2026-11-02T10:45:00Z',
          results_available: true,
          has_pending_marking: false,
        },
        {
          id: 103,
          quiz_id: 3,
          quiz_title: 'Defense Against Dark Arts Practical',
          subject_name: 'DADA',
          teacher_name: 'Prof. Lupin',
          score: null,
          total_marks: 100,
          percentage: null,
          passing_marks: 50,
          is_passed: false,
          is_submitted: false,
          is_completed: false,
          started_at: '2026-11-03T09:00:00Z',
          submitted_at: null,
          results_available: false,
          has_pending_marking: false,
        },
      ],
    };

    it('renders page titled Results with progress strip and accessible mini bars', async () => {
      vi.mocked(studentApi.getStudentAttempts).mockResolvedValue(mockAttemptsPayload as unknown as StudentAttemptsData);

      render(
        <MemoryRouter>
          <StudentAttemptsList />
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.getByTestId('results-page-title')).toHaveTextContent('Results');
      });

      // Progress strip stats: Completed, Average, Best
      expect(screen.getByTestId('stat-completed')).toHaveTextContent('2');
      expect(screen.getByTestId('stat-average')).toHaveTextContent('64%');
      expect(screen.getByTestId('stat-best')).toHaveTextContent('85%');

      // Accessible mini bars with values as visible text
      expect(screen.getByTestId('mini-bar-text-0')).toHaveTextContent('42%');
      expect(screen.getByTestId('mini-bar-text-1')).toHaveTextContent('85%');
      const progressBars = screen.getAllByRole('progressbar');
      expect(progressBars.length).toBe(2);
      expect(progressBars[0]).toHaveAttribute('aria-valuenow', '42');
      expect(progressBars[1]).toHaveAttribute('aria-valuenow', '85');
    });

    it('enforces encouraging wording: uses Not yet passed and never Failed or Needs improvement', async () => {
      vi.mocked(studentApi.getStudentAttempts).mockResolvedValue(mockAttemptsPayload as unknown as StudentAttemptsData);

      render(
        <MemoryRouter>
          <StudentAttemptsList />
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.getByText('Potions Theory')).toBeInTheDocument();
      });

      // Badge for unpassed attempt and segmented filter both use 'Not yet passed'
      expect(screen.getByTestId('result-outcome-102')).toHaveTextContent('Not yet passed');
      expect(screen.getByTestId('filter-not_yet_passed')).toHaveTextContent('Not yet passed');

      // Ensure forbidden words do not exist anywhere in the component
      expect(screen.queryByText(/failed/i)).not.toBeInTheDocument();
      expect(screen.queryByText(/needs improvement/i)).not.toBeInTheDocument();
    });

    it('handles segmented filters (All, Passed, Not yet passed, In progress)', async () => {
      vi.mocked(studentApi.getStudentAttempts).mockResolvedValue(mockAttemptsPayload as unknown as StudentAttemptsData);

      render(
        <MemoryRouter>
          <StudentAttemptsList />
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.getByTestId('filter-all')).toBeInTheDocument();
      });

      // Default: All tab is active, all 3 attempts rendered
      expect(screen.getByText('Mathematics Final Exam')).toBeInTheDocument();
      expect(screen.getByText('Potions Theory')).toBeInTheDocument();
      expect(screen.getByText('Defense Against Dark Arts Practical')).toBeInTheDocument();

      // Click 'Passed' tab
      fireEvent.click(screen.getByTestId('filter-passed'));
      expect(screen.getByText('Mathematics Final Exam')).toBeInTheDocument();
      expect(screen.queryByText('Potions Theory')).not.toBeInTheDocument();
      expect(screen.queryByText('Defense Against Dark Arts Practical')).not.toBeInTheDocument();

      // Click 'Not yet passed' tab
      fireEvent.click(screen.getByTestId('filter-not_yet_passed'));
      expect(screen.queryByText('Mathematics Final Exam')).not.toBeInTheDocument();
      expect(screen.getByText('Potions Theory')).toBeInTheDocument();
      expect(screen.queryByText('Defense Against Dark Arts Practical')).not.toBeInTheDocument();

      // Click 'In progress' tab
      fireEvent.click(screen.getByTestId('filter-in_progress'));
      expect(screen.queryByText('Mathematics Final Exam')).not.toBeInTheDocument();
      expect(screen.queryByText('Potions Theory')).not.toBeInTheDocument();
      expect(screen.getByText('Defense Against Dark Arts Practical')).toBeInTheDocument();

      // Click 'All' tab again
      fireEvent.click(screen.getByTestId('filter-all'));
      expect(screen.getByText('Mathematics Final Exam')).toBeInTheDocument();
      expect(screen.getByText('Potions Theory')).toBeInTheDocument();
      expect(screen.getByText('Defense Against Dark Arts Practical')).toBeInTheDocument();
    });

    it('displays unreleased notice when results_available is false for completed attempt', async () => {
      const payloadWithUnreleased = {
        total_attempts: 1,
        completed_attempts_count: 1,
        avg_score: 0,
        avg_percentage: 0,
        best_percentage: 0,
        attempts: [
          {
            id: 104,
            quiz_id: 4,
            quiz_title: 'History of Magic Essay',
            subject_name: 'History',
            teacher_name: 'Prof. Binns',
            score: null,
            total_marks: 50,
            percentage: null,
            passing_marks: 25,
            is_passed: false,
            is_submitted: true,
            is_completed: true,
            started_at: '2026-11-04T10:00:00Z',
            submitted_at: '2026-11-04T11:00:00Z',
            results_available: false,
            results_released: false,
            has_pending_marking: false,
          },
        ],
      };

      vi.mocked(studentApi.getStudentAttempts).mockResolvedValue(payloadWithUnreleased as unknown as StudentAttemptsData);

      render(
        <MemoryRouter>
          <StudentAttemptsList />
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.getByText('History of Magic Essay')).toBeInTheDocument();
      });

      expect(screen.getByText('Your teacher will release results after marking')).toBeInTheDocument();
    });

    it('announces loading while the attempts list is pending', () => {
      vi.mocked(studentApi.getStudentAttempts).mockReturnValue(new Promise(() => {}));

      render(
        <MemoryRouter>
          <StudentAttemptsList />
        </MemoryRouter>
      );

      expect(screen.getByRole('status', { name: 'Loading results' })).toHaveAttribute(
        'aria-busy',
        'true',
      );
      expect(screen.getByTestId('student-attempts-loading')).toBeInTheDocument();
    });

    it('shows an empty state and quiz action when there are no attempts', async () => {
      vi.mocked(studentApi.getStudentAttempts).mockResolvedValue({
        total_attempts: 0,
        completed_attempts_count: 0,
        avg_score: 0,
        avg_percentage: 0,
        best_percentage: 0,
        attempts: [],
      });

      render(
        <MemoryRouter>
          <StudentAttemptsList />
        </MemoryRouter>
      );

      expect(await screen.findByRole('region', { name: 'No results found' })).toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'Explore Quizzes' })).toHaveAttribute(
        'href',
        '/student/quizzes',
      );
    });

    it('shows an actionable error state when attempts cannot be loaded', async () => {
      vi.mocked(studentApi.getStudentAttempts).mockRejectedValue(new Error('Network unavailable'));

      render(
        <MemoryRouter>
          <StudentAttemptsList />
        </MemoryRouter>
      );

      expect(await screen.findByTestId('student-attempts-error')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument();
    });
  });

  describe('StudentQuizResult (Result Detail)', () => {
    const passedResultData = {
      attempt_id: 201,
      quiz_id: 10,
      quiz_title: 'Charms Practical Exam',
      subject_name: 'Charms',
      student_name: 'Hermione Granger',
      teacher_name: 'Prof. Flitwick',
      admission_number: 'ADM-002',
      score: 36,
      total_marks: 50,
      percentage: 72,
      passing_marks: 25,
      is_passed: true,
      has_pending_marking: false,
      results_released: true,
      results_available: true,
      started_at: '2026-11-05T09:00:00Z',
      submitted_at: '2026-11-05T09:45:00Z',
      duration_minutes: 45,
      can_attempt: true,
      remaining_attempts: 2,
      max_attempts: 3,
      allow_review: true,
      show_correct_answers: true,
      section_scores: [
        { section_id: 1, title: 'Wand Movements', score: 18, total_marks: 25 },
        { section_id: 2, title: 'Incantations', score: 18, total_marks: 25 },
      ],
      questions: [
        {
          id: 1,
          question_text: 'What is the incantation for the Levitation Charm?',
          question_type: 'multiple_choice',
          marks: 10,
          marks_obtained: 10,
          is_correct: true,
          is_pending_marking: false,
          student_answer: 'Wingardium Leviosa',
          correct_answer: 'Wingardium Leviosa',
          choices: [
            { id: 1, choice_text: 'Wingardium Leviosa', is_correct: true, is_selected: true },
            { id: 2, choice_text: 'Alohomora', is_correct: false, is_selected: false },
          ],
        },
        {
          id: 2,
          question_text: 'What gesture accompanies the Fire-Making Spell?',
          question_type: 'multiple_choice',
          marks: 10,
          marks_obtained: 0,
          is_correct: false,
          is_pending_marking: false,
          student_answer: 'Flick',
          correct_answer: 'Triangle motion',
          choices: [
            { id: 3, choice_text: 'Triangle motion', is_correct: true, is_selected: false },
            { id: 4, choice_text: 'Flick', is_correct: false, is_selected: true },
          ],
        },
        {
          id: 3,
          question_text: 'Name three uses of the Cheering Charm.',
          question_type: 'multiple_choice',
          marks: 10,
          marks_obtained: 0,
          is_correct: false,
          is_pending_marking: false,
          student_answer: '',
          correct_answer: 'Cheering',
          choices: [],
        },
        {
          id: 4,
          question_text: 'Essay on memory charms.',
          question_type: 'essay',
          marks: 20,
          marks_obtained: 0,
          is_correct: false,
          is_pending_marking: true,
          student_answer: 'Draft essay.',
          choices: [],
        },
      ],
    };

    it('renders score ring (72% and 36 / 50), headline, submitted time, time taken, and unanswered count', async () => {
      vi.mocked(studentApi.getStudentQuizResult).mockResolvedValue(passedResultData as unknown as StudentQuizResultData);

      render(
        <MemoryRouter initialEntries={['/student/attempts/201/result']}>
          <Routes>
            <Route path="/student/attempts/:id/result" element={<StudentQuizResult />} />
          </Routes>
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.getByTestId('score-percentage')).toHaveTextContent('72%');
      });

      expect(screen.getByTestId('score-marks')).toHaveTextContent('36 / 50');
      expect(screen.getByTestId('result-headline')).toHaveTextContent('Well done, you passed!');
      expect(screen.getByTestId('time-taken')).toHaveTextContent('Time taken: 45 mins');
      expect(screen.getByTestId('unanswered-count')).toHaveTextContent('1 question unanswered');
    });

    it('renders section scores as compact rows without nested cards', async () => {
      vi.mocked(studentApi.getStudentQuizResult).mockResolvedValue(passedResultData as unknown as StudentQuizResultData);

      render(
        <MemoryRouter initialEntries={['/student/attempts/201/result']}>
          <Routes>
            <Route path="/student/attempts/:id/result" element={<StudentQuizResult />} />
          </Routes>
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.getByTestId('section-scores-card')).toBeInTheDocument();
      });

      const sectionScoresCard = screen.getByTestId('section-scores-card');
      expect(screen.getByText('Wand Movements')).toBeInTheDocument();
      expect(screen.getByTestId('section-score-1')).toHaveTextContent('18 / 25');
      expect(screen.getByText('Incantations')).toBeInTheDocument();
      expect(screen.getByTestId('section-score-2')).toHaveTextContent('18 / 25');
      expect(sectionScoresCard.querySelectorAll('[data-slot="card"]')).toHaveLength(0);
    });

    it('renders question status with BOTH icon and word (never colour alone) and filters incorrect only', async () => {
      vi.mocked(studentApi.getStudentQuizResult).mockResolvedValue(passedResultData as unknown as StudentQuizResultData);

      render(
        <MemoryRouter initialEntries={['/student/attempts/201/result']}>
          <Routes>
            <Route path="/student/attempts/:id/result" element={<StudentQuizResult />} />
          </Routes>
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.getByTestId('question-review-section')).toBeInTheDocument();
      });

      // Verify each status has its exact text word
      expect(screen.getByTestId('status-word-correct')).toHaveTextContent('Correct');
      expect(screen.getByTestId('status-word-incorrect')).toHaveTextContent('Incorrect');
      expect(screen.getByTestId('status-word-not-answered')).toHaveTextContent('Not answered');
      expect(screen.getByTestId('status-word-awaiting-marking')).toHaveTextContent('Awaiting marking');

      // Verify marks_obtained / marks rendering
      expect(screen.getByTestId('question-review-item-1')).toHaveTextContent('10 / 10 pts');
      expect(screen.getByTestId('question-review-item-2')).toHaveTextContent('0 / 10 pts');

      // Show incorrect only filter toggle
      const checkbox = screen.getByTestId('show-incorrect-only-checkbox');
      expect(checkbox).not.toBeChecked();
      expect(screen.getByTestId('question-review-item-1')).toBeInTheDocument();
      expect(screen.getByTestId('question-review-item-2')).toBeInTheDocument();

      fireEvent.click(checkbox);
      expect(checkbox).toBeChecked();

      // Only question 2 (incorrect) should be visible; question 1 (correct), 3 (not answered), 4 (awaiting) hidden
      expect(screen.getByTestId('question-review-item-2')).toBeInTheDocument();
      expect(screen.queryByTestId('question-review-item-1')).not.toBeInTheDocument();
      expect(screen.queryByTestId('question-review-item-3')).not.toBeInTheDocument();
      expect(screen.queryByTestId('question-review-item-4')).not.toBeInTheDocument();
    });

    it('handles actions: review my answers, try again retake rules, and print result', async () => {
      vi.mocked(studentApi.getStudentQuizResult).mockResolvedValue(passedResultData as unknown as StudentQuizResultData);

      render(
        <MemoryRouter initialEntries={['/student/attempts/201/result']}>
          <Routes>
            <Route path="/student/attempts/:id/result" element={<StudentQuizResult />} />
          </Routes>
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.getByTestId('action-review-answers')).toBeInTheDocument();
      });

      // Retake button rule: visible because can_attempt is true and remaining_attempts is 2
      const tryAgainBtn = screen.getByTestId('action-try-again');
      expect(tryAgainBtn).toBeInTheDocument();
      expect(tryAgainBtn).toHaveTextContent('Try again - 2 attempts left');
      expect(tryAgainBtn).toHaveAttribute('href', '/student/quizzes/10');

      // Print result button
      expect(screen.getByTestId('action-print-result')).toBeInTheDocument();
    });

    it('hides retake button when attempts are exhausted or can_attempt is false', async () => {
      const noRetakeData = {
        ...passedResultData,
        can_attempt: false,
        remaining_attempts: 0,
      };

      vi.mocked(studentApi.getStudentQuizResult).mockResolvedValue(noRetakeData as unknown as StudentQuizResultData);

      render(
        <MemoryRouter initialEntries={['/student/attempts/201/result']}>
          <Routes>
            <Route path="/student/attempts/:id/result" element={<StudentQuizResult />} />
          </Routes>
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.getByTestId('action-review-answers')).toBeInTheDocument();
      });

      expect(screen.queryByTestId('action-try-again')).not.toBeInTheDocument();
    });

    it('renders encouraging headline Not there yet when not passed without using Failed or Needs improvement', async () => {
      const unpassedResultData = {
        ...passedResultData,
        is_passed: false,
        score: 20,
        percentage: 40,
        passing_marks: 25,
      };

      vi.mocked(studentApi.getStudentQuizResult).mockResolvedValue(unpassedResultData as unknown as StudentQuizResultData);

      render(
        <MemoryRouter initialEntries={['/student/attempts/201/result']}>
          <Routes>
            <Route path="/student/attempts/:id/result" element={<StudentQuizResult />} />
          </Routes>
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.getByTestId('result-headline')).toBeInTheDocument();
      });

      expect(screen.getByTestId('result-headline')).toHaveTextContent('Not there yet. The pass mark is 50%.');
      expect(screen.queryByText(/failed/i)).not.toBeInTheDocument();
      expect(screen.queryByText(/needs improvement/i)).not.toBeInTheDocument();
    });

    it('displays unreleased pending screen when results are held by teacher', async () => {
      const heldResultData = {
        ...passedResultData,
        results_available: false,
        results_released: false,
        submitted_at: '2026-11-05T09:45:00Z',
      };

      vi.mocked(studentApi.getStudentQuizResult).mockResolvedValue(heldResultData as unknown as StudentQuizResultData);

      render(
        <MemoryRouter initialEntries={['/student/attempts/201/result']}>
          <Routes>
            <Route path="/student/attempts/:id/result" element={<StudentQuizResult />} />
          </Routes>
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.getByTestId('student-quiz-result-pending')).toBeInTheDocument();
      });

      expect(screen.getByText('Your teacher will release results after marking')).toBeInTheDocument();
      expect(screen.getByText(/Submitted on/i)).toBeInTheDocument();
    });

    it('offers retry when result loading fails', async () => {
      vi.mocked(studentApi.getStudentQuizResult).mockRejectedValue(new Error('Network unavailable'));

      render(
        <MemoryRouter initialEntries={['/student/attempts/201/result']}>
          <Routes>
            <Route path="/student/attempts/:id/result" element={<StudentQuizResult />} />
          </Routes>
        </MemoryRouter>
      );

      expect(await screen.findByTestId('student-quiz-result-error')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument();
    });

    it('announces the result loading state while content is pending', () => {
      vi.mocked(studentApi.getStudentQuizResult).mockReturnValue(new Promise(() => {}));

      render(
        <MemoryRouter initialEntries={['/student/attempts/201/result']}>
          <Routes>
            <Route path="/student/attempts/:id/result" element={<StudentQuizResult />} />
          </Routes>
        </MemoryRouter>
      );

      expect(screen.getByRole('status', { name: 'Loading assessment results' })).toHaveAttribute(
        'aria-busy',
        'true',
      );
    });
  });
});
