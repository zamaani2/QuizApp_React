import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { StudentQuizDetail } from './StudentQuizDetail';
import type { StudentQuizDetail as IStudentQuizDetail } from '../../types/student';

const createMockQuiz = (overrides: Partial<IStudentQuizDetail> = {}): IStudentQuizDetail => ({
  id: 101,
  title: 'Advanced Potions Exam',
  description: 'Preparation test for brewing draught of peace.',
  instructions: 'No talking or opening books during the exam.',
  subject_name: 'Potions',
  teacher_name: 'Prof. Snape',
  duration_minutes: 45,
  total_questions: 15,
  total_marks: 30,
  passing_marks: 15,
  pass_percentage: 50,
  max_attempts: 2,
  attempts_count: 0,
  remaining_attempts: 2,
  can_attempt: true,
  attempt_message: '',
  require_password: false,
  in_progress_attempt_id: null,
  remaining_seconds: null,
  sections: [
    {
      id: 1,
      title: 'Section A: Ingredients',
      question_count: 5,
      time_limit: 15,
      choose_n: 3,
    },
    {
      id: 2,
      title: 'Section B: Procedures',
      question_count: 10,
      time_limit: 30,
      choose_n: null,
    },
  ],
  results_policy: 'immediate',
  best_score: null,
  best_percentage: null,
  results_available: false,
  available_from: '2026-11-15T09:00:00Z',
  available_until: '2026-11-16T18:00:00Z',
  past_attempts: [],
  ...overrides,
});

describe('StudentQuizDetail - S-3 Before you start', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  const renderDetail = (quizData: IStudentQuizDetail) => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => quizData,
    });

    return render(
      <MemoryRouter initialEntries={[`/student/quizzes/${quizData.id}`]}>
        <Routes>
          <Route path="/student/quizzes/:id" element={<StudentQuizDetail />} />
        </Routes>
      </MemoryRouter>
    );
  };

  it('announces the loading state while quiz details are pending', () => {
    global.fetch = vi.fn().mockReturnValue(new Promise(() => {}));

    render(
      <MemoryRouter initialEntries={['/student/quizzes/101']}>
        <Routes>
          <Route path="/student/quizzes/:id" element={<StudentQuizDetail />} />
        </Routes>
      </MemoryRouter>
    );

    expect(screen.getByRole('status', { name: 'Loading quiz details' })).toHaveAttribute(
      'aria-busy',
      'true',
    );
  });

  it('shows retry and back navigation when quiz details cannot be loaded', async () => {
    global.fetch = vi.fn().mockRejectedValue(new Error('Network unavailable'));

    render(
      <MemoryRouter initialEntries={['/student/quizzes/101']}>
        <Routes>
          <Route path="/student/quizzes/:id" element={<StudentQuizDetail />} />
        </Routes>
      </MemoryRouter>
    );

    expect(await screen.findByTestId('student-quiz-detail-error')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to Available Quizzes' })).toHaveAttribute(
      'href',
      '/student/quizzes',
    );
  });

  it('renders "Before you start" header, fact tiles, sections summary, and rules', async () => {
    const mock = createMockQuiz();
    renderDetail(mock);

    await waitFor(() => {
      expect(screen.getByText('Before you start')).toBeInTheDocument();
    });

    // Header info
    expect(screen.getByTestId('quiz-title')).toHaveTextContent('Advanced Potions Exam');
    expect(screen.getByTestId('quiz-subject-badge')).toHaveTextContent('Potions');
    expect(screen.getByText(/Prof\. Snape/)).toBeInTheDocument();

    // 3 Fact tiles
    expect(screen.getByTestId('fact-tile-time')).toHaveTextContent('45 min');
    expect(screen.getByTestId('fact-tile-structure')).toHaveTextContent('2 sections');
    expect(screen.getByTestId('fact-tile-attempts')).toHaveTextContent('2 left');

    // Section summary in "How it works"
    expect(screen.getByTestId('section-summary-1')).toHaveTextContent('Section A: Ingredients');
    expect(screen.getByTestId('section-summary-1')).toHaveTextContent('15 min');
    expect(screen.getByTestId('section-summary-1')).toHaveTextContent('Answer 3 of 5');

    expect(screen.getByTestId('section-summary-2')).toHaveTextContent('Section B: Procedures');
    expect(screen.getByTestId('section-summary-2')).toHaveTextContent('30 min');
    expect(screen.getByTestId('section-summary-2')).toHaveTextContent('Answer all 10');

    // Rules list
    expect(screen.getByText('The timer starts when you press Start.')).toBeInTheDocument();
    expect(screen.getByText('Timed sections lock when you move on or time ends.')).toBeInTheDocument();
    expect(screen.getByText('Answers save automatically as you work.')).toBeInTheDocument();
    expect(screen.getByText('Results are shown immediately after submission.')).toBeInTheDocument();
  });

  it('enforces checkbox gating for timed quizzes before enabling Start', async () => {
    const mock = createMockQuiz({ duration_minutes: 30 });
    renderDetail(mock);

    await waitFor(() => {
      expect(screen.getByTestId('start-quiz-button')).toBeInTheDocument();
    });

    const startBtn = screen.getByTestId('start-quiz-button');
    const checkbox = screen.getByTestId('instructions-checkbox');

    // Initially disabled because instructions are not read
    expect(startBtn).toBeDisabled();

    // Check the box
    fireEvent.click(checkbox);
    expect(checkbox).toBeChecked();
    expect(startBtn).not.toBeDisabled();

    // Uncheck again
    fireEvent.click(checkbox);
    expect(checkbox).not.toBeChecked();
    expect(startBtn).toBeDisabled();
  });

  it('shows confirm dialog with exact text for timed quizzes upon clicking Start', async () => {
    const mock = createMockQuiz({ duration_minutes: 40 });
    renderDetail(mock);

    await waitFor(() => {
      expect(screen.getByTestId('start-quiz-button')).toBeInTheDocument();
    });

    // Check agreement
    fireEvent.click(screen.getByTestId('instructions-checkbox'));
    const startBtn = screen.getByTestId('start-quiz-button');
    expect(startBtn).not.toBeDisabled();

    // Click start
    fireEvent.click(startBtn);

    // Confirm dialog opens
    expect(screen.getByTestId('timed-confirm-message')).toHaveTextContent(
      'You have 40 minutes. The clock will not pause.'
    );
    expect(screen.getByTestId('cancel-timed-quiz-button')).toBeInTheDocument();
    expect(screen.getByTestId('confirm-start-timed-quiz-button')).toBeInTheDocument();

    // Can cancel
    fireEvent.click(screen.getByTestId('cancel-timed-quiz-button'));
    expect(screen.queryByTestId('timed-confirm-message')).not.toBeInTheDocument();
  });

  it('renders password field with show/hide toggle and displays error beside the field', async () => {
    const mock = createMockQuiz({ require_password: true, duration_minutes: 0, sections: [] });
    renderDetail(mock);

    await waitFor(() => {
      expect(screen.getByTestId('quiz-password-input')).toBeInTheDocument();
    });

    const input = screen.getByTestId('quiz-password-input');
    const toggleBtn = screen.getByTestId('password-toggle-btn');

    expect(input).toHaveAttribute('type', 'password');
    fireEvent.click(toggleBtn);
    expect(input).toHaveAttribute('type', 'text');
    fireEvent.click(toggleBtn);
    expect(input).toHaveAttribute('type', 'password');

    // If submitted without entering password, error displays beside field
    const startBtn = screen.getByTestId('start-quiz-button');
    expect(startBtn).toBeDisabled(); // Disabled when empty

    fireEvent.change(input, { target: { value: 'wrongpass' } });
    expect(startBtn).not.toBeDisabled();

    // Mock API rejection for invalid password
    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 400,
      json: async () => ({ message: 'Incorrect quiz password entered.' }),
    });

    fireEvent.click(startBtn);

    await waitFor(() => {
      const errorMsg = screen.getByTestId('password-error');
      expect(errorMsg).toHaveTextContent('Incorrect quiz password entered.');
    });
  });

  it('renders resume state showing remaining time in the sticky bottom bar', async () => {
    const mock = createMockQuiz({
      in_progress_attempt_id: 88,
      remaining_seconds: 754, // 12 mins 34 secs
    });
    renderDetail(mock);

    await waitFor(() => {
      expect(screen.getByTestId('resume-quiz-button')).toBeInTheDocument();
    });

    const resumeBtn = screen.getByTestId('resume-quiz-button');
    expect(resumeBtn).toHaveTextContent('Resume (12:34 left)');
    // No instructions checkbox required when resuming
    expect(screen.queryByTestId('instructions-checkbox')).not.toBeInTheDocument();
  });

  it('renders closing date and relative hint under 48 hours', async () => {
    // 5 hours from now
    const fiveHoursLater = new Date(Date.now() + 5 * 3600 * 1000).toISOString();
    const mock = createMockQuiz({
      available_until: fiveHoursLater,
    });
    renderDetail(mock);

    await waitFor(() => {
      expect(screen.getByTestId('closing-datetime')).toBeInTheDocument();
    });

    expect(screen.getByTestId('opening-datetime')).toHaveTextContent(
      new Date(mock.available_from!).toLocaleString(undefined, {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
      })
    );
    expect(screen.getByTestId('closing-datetime')).toHaveTextContent(
      new Date(mock.available_until!).toLocaleString(undefined, {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
      })
    );

    const hint = screen.getByTestId('closing-relative-hint');
    expect(hint).toHaveTextContent(/Closes in (5 hours|less than|around)/i);
  });
});
