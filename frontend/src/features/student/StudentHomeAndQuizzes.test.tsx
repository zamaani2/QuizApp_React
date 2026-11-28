import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent, within } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { StudentDashboard } from './StudentDashboard';
import { StudentQuizList } from './StudentQuizList';
import type { StudentDashboardData, StudentQuiz } from '../../types/student';

describe('S-4: Home, Navigation and Quiz List', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  describe('Home Screen ("Up next" Selection Rule)', () => {
    const baseDashboardData: StudentDashboardData = {
      student_name: 'Hermione Granger',
      admission_number: 'ADM-GRYFF-02',
      class_name: 'Year 5 SHS',
      academic_year: '2026/2027',
      term: 'Term 2',
      total_available: 2,
      total_completed: 1,
      total_in_progress: 1,
      avg_score: 95.0,
      best_score: 98.0,
      available_quizzes: [
        {
          id: 201,
          title: 'Charms Practical Exam',
          subject_name: 'Charms',
          duration_minutes: 30,
          total_questions: 10,
          total_marks: 20,
          max_attempts: 2,
          attempts_count: 0,
          available_until: '2026-11-20T12:00:00Z',
          closes_at: '2026-11-20T12:00:00Z',
          sections_count: 2,
        },
        {
          id: 202,
          title: 'Transfiguration Quiz',
          subject_name: 'Transfiguration',
          duration_minutes: 45,
          total_questions: 15,
          total_marks: 30,
          max_attempts: 1,
          attempts_count: 0,
          available_until: '2026-11-18T10:00:00Z', // Closes sooner!
          closes_at: '2026-11-18T10:00:00Z',
          sections_count: 1,
        },
      ],
      upcoming_quizzes: [
        {
          id: 301,
          title: 'Arithmancy Midterm',
          subject_name: 'Arithmancy',
          duration_minutes: 60,
          total_questions: 20,
          total_marks: 40,
          max_attempts: 1,
          available_from: '2026-11-25T08:00:00Z',
          opens_at: '2026-11-25T08:00:00Z',
          available_until: '2026-11-30T18:00:00Z',
          closes_at: '2026-11-30T18:00:00Z',
          sections_count: 3,
        },
      ],
      in_progress_attempts: [
        {
          id: 111,
          quiz_id: 201,
          quiz_title: 'Charms Practical Exam',
          subject_name: 'Charms',
          started_at: '2026-11-16T09:00:00Z',
          time_remaining_seconds: 780, // 13:00
          duration_minutes: 30,
          sections_count: 2,
          max_attempts: 2,
          attempt_number: 1,
          closes_at: '2026-11-20T12:00:00Z',
        },
      ],
      recent_attempts: [
        {
          id: 90,
          quiz_id: 100,
          quiz_title: 'Potions Basics',
          subject_name: 'Potions',
          score: 19,
          total_marks: 20,
          percentage: 95,
          is_passed: true,
          results_available: true,
          submitted_at: '2026-11-14T15:30:00Z',
        },
      ],
    };

    const renderDashboard = (mockData: StudentDashboardData) => {
      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => mockData,
      });

      return render(
        <MemoryRouter initialEntries={['/student/dashboard']}>
          <StudentDashboard />
        </MemoryRouter>
      );
    };

    it('Rule 1: Selects an in-progress attempt first (with time left and "Continue" button)', async () => {
      renderDashboard(baseDashboardData);

      await waitFor(() => {
        expect(screen.getByTestId('up-next-card')).toBeInTheDocument();
      });

      // Greeting with class and term
      expect(screen.getByTestId('dashboard-greeting')).toHaveTextContent('Welcome back, Hermione Granger!');
      expect(screen.getByTestId('dashboard-class-term')).toHaveTextContent('Class: Year 5 SHS • Term 2');

      // Up Next card has in-progress attempt
      expect(screen.getByTestId('up-next-title')).toHaveTextContent('Charms Practical Exam');
      expect(screen.getByTestId('up-next-subject')).toHaveTextContent('Charms');
      expect(screen.getByText(/13:00 left/i)).toBeInTheDocument();

      // Meta line: (time, sections, attempts)
      const metaLine = screen.getByTestId('up-next-meta-line');
      expect(metaLine).toHaveTextContent('30 min • 2 sections • 1 attempt left');

      // Primary button
      const actionBtn = screen.getByTestId('up-next-action-btn');
      expect(actionBtn).toHaveTextContent('Continue');
      expect(actionBtn).toHaveAttribute('href', '/student/take/111');

      // Removed marketing banner, shortcut buttons, and stat boxes
      expect(screen.queryByText('QUIZAPP WORKSPACE')).toBeNull();
      expect(screen.queryByText('Practise questions and past papers')).toBeNull();
      expect(screen.queryByText('Start studying')).toBeNull();
      expect(screen.queryByText('Personal Best')).toBeNull();
    });

    it('Rule 2: Else selects the available quiz closing soonest ("Read instructions and start")', async () => {
      const dataWithoutInProgress: StudentDashboardData = {
        ...baseDashboardData,
        in_progress_attempts: [],
      };

      renderDashboard(dataWithoutInProgress);

      await waitFor(() => {
        expect(screen.getByTestId('up-next-card')).toBeInTheDocument();
      });

      // Transfiguration closes on Nov 18, Charms closes on Nov 20 -> Transfiguration chosen!
      expect(screen.getByTestId('up-next-title')).toHaveTextContent('Transfiguration Quiz');
      expect(screen.getByTestId('up-next-subject')).toHaveTextContent('Transfiguration');

      const actionBtn = screen.getByTestId('up-next-action-btn');
      expect(actionBtn).toHaveTextContent('Read instructions and start');
      expect(actionBtn).toHaveAttribute('href', '/student/quizzes/202');
    });

    it('Rule 3: Else selects the next upcoming quiz if no available quizzes', async () => {
      const dataOnlyUpcoming: StudentDashboardData = {
        ...baseDashboardData,
        in_progress_attempts: [],
        available_quizzes: [],
      };

      renderDashboard(dataOnlyUpcoming);

      await waitFor(() => {
        expect(screen.getByTestId('up-next-card')).toBeInTheDocument();
      });

      expect(screen.getByTestId('up-next-title')).toHaveTextContent('Arithmancy Midterm');
      expect(screen.getByTestId('up-next-subject')).toHaveTextContent('Arithmancy');
      expect(screen.getByText(/Opens/)).toBeInTheDocument();

      const actionBtn = screen.getByTestId('up-next-action-btn');
      expect(actionBtn).toHaveTextContent('Read instructions and start');
      expect(actionBtn).toHaveAttribute('href', '/student/quizzes/301');
    });

    it('Empty state: Displays polite message when no assessments exist at all', async () => {
      const emptyData: StudentDashboardData = {
        ...baseDashboardData,
        in_progress_attempts: [],
        available_quizzes: [],
        upcoming_quizzes: [],
        recent_attempts: [],
      };

      renderDashboard(emptyData);

      await waitFor(() => {
        expect(screen.getByTestId('up-next-empty')).toBeInTheDocument();
      });

      expect(screen.getByText('All caught up!')).toBeInTheDocument();
      expect(screen.getByTestId('coming-up-empty')).toBeInTheDocument();
      expect(screen.getByTestId('latest-result-empty')).toBeInTheDocument();
    });

    it('Renders "Coming up" (next 3, each with status chip) and "Latest result"', async () => {
      renderDashboard(baseDashboardData);

      await waitFor(() => {
        expect(screen.getByTestId('coming-up-list')).toBeInTheDocument();
      });

      // Coming up list contains candidates excluding the Up Next in-progress item (201)
      const comingUp = screen.getByTestId('coming-up-list');
      expect(within(comingUp).getByText('Transfiguration Quiz')).toBeInTheDocument();
      expect(within(comingUp).getByText('Arithmancy Midterm')).toBeInTheDocument();

      // Check status chips
      expect(screen.getByTestId('status-chip-0')).toHaveTextContent(/Available/i);

      // Latest result card
      expect(screen.getByTestId('latest-result-card')).toBeInTheDocument();
      expect(screen.getByTestId('latest-result-title')).toHaveTextContent('Potions Basics');
      expect(screen.getByTestId('latest-result-score')).toHaveTextContent('95% (19/20)');
      expect(screen.getByTestId('latest-result-status-badge')).toHaveTextContent('Passed');
      expect(screen.getByTestId('latest-result-review-link')).toHaveAttribute(
        'href',
        '/student/attempts/90/result'
      );
    });

    it('announces the dashboard loading state while content is pending', () => {
      global.fetch = vi.fn().mockReturnValue(new Promise(() => {}));

      render(
        <MemoryRouter>
          <StudentDashboard />
        </MemoryRouter>
      );

      expect(screen.getByRole('status', { name: 'Loading dashboard' })).toHaveAttribute(
        'aria-busy',
        'true',
      );
    });

    it('shows a retry action when dashboard loading fails', async () => {
      global.fetch = vi.fn().mockRejectedValue(new Error('Network unavailable'));

      render(
        <MemoryRouter>
          <StudentDashboard />
        </MemoryRouter>
      );

      expect(await screen.findByTestId('student-dashboard-error')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument();
    });
  });

  describe('Quizzes Screen (Segmented Control & Filtering)', () => {
    const mockQuizzesList: StudentQuiz[] = [
      {
        id: 1,
        title: 'History of Magic Quiz',
        description: 'Medieval witch burnings review',
        subject_name: 'History of Magic',
        teacher_name: 'Prof. Binns',
        academic_year: '2026/2027',
        term: 'Term 1',
        duration_minutes: 30,
        total_questions: 10,
        total_marks: 20,
        max_attempts: 2,
        attempts_count: 0,
        status: 'available',
        can_attempt: true,
        attempt_message: '',
        best_score: null,
        best_percentage: null,
        in_progress_attempt_id: null,
        available_from: null,
        available_until: '2026-11-20T14:00:00Z',
        closes_at: '2026-11-20T14:00:00Z',
      },
      {
        id: 2,
        title: 'Herbology Practical',
        description: 'Mandrakes and Venomous Tentacula',
        subject_name: 'Herbology',
        teacher_name: 'Prof. Sprout',
        academic_year: '2026/2027',
        term: 'Term 1',
        duration_minutes: 45,
        total_questions: 15,
        total_marks: 30,
        max_attempts: 1,
        attempts_count: 1,
        status: 'in_progress',
        can_attempt: true,
        attempt_message: '',
        best_score: null,
        best_percentage: null,
        in_progress_attempt_id: 555,
        available_from: null,
        available_until: '2026-11-19T10:00:00Z', // Closes sooner than History of Magic
        closes_at: '2026-11-19T10:00:00Z',
      },
      {
        id: 3,
        title: 'Astronomy Midterm',
        description: 'Constellations and moons of Jupiter',
        subject_name: 'Astronomy',
        teacher_name: 'Prof. Sinistra',
        academic_year: '2026/2027',
        term: 'Term 1',
        duration_minutes: 60,
        total_questions: 20,
        total_marks: 40,
        max_attempts: 1,
        attempts_count: 0,
        status: 'upcoming',
        can_attempt: false,
        attempt_message: 'Starts on Nov 25',
        best_score: null,
        best_percentage: null,
        in_progress_attempt_id: null,
        available_from: '2026-11-25T09:00:00Z',
        opens_at: '2026-11-25T09:00:00Z',
        available_until: '2026-11-30T18:00:00Z',
        closes_at: '2026-11-30T18:00:00Z',
      },
      {
        id: 4,
        title: 'Defense Against Dark Arts Completed',
        description: 'Boggarts review',
        subject_name: 'DADA',
        teacher_name: 'Prof. Lupin',
        academic_year: '2026/2027',
        term: 'Term 1',
        duration_minutes: 30,
        total_questions: 10,
        total_marks: 20,
        max_attempts: 1,
        attempts_count: 1,
        status: 'completed',
        can_attempt: false,
        attempt_message: 'Completed',
        best_score: 18,
        best_percentage: 90,
        in_progress_attempt_id: null,
        available_from: null,
        available_until: null,
      },
      {
        id: 5,
        title: 'Potions First Week Assessment',
        description: 'Cure for boils',
        subject_name: 'Potions',
        teacher_name: 'Prof. Snape',
        academic_year: '2026/2027',
        term: 'Term 1',
        duration_minutes: 20,
        total_questions: 5,
        total_marks: 10,
        max_attempts: 1,
        attempts_count: 0,
        status: 'expired',
        can_attempt: false,
        attempt_message: 'Past deadline',
        best_score: null,
        best_percentage: null,
        in_progress_attempt_id: null,
        available_from: null,
        available_until: '2026-11-01T12:00:00Z',
        closes_at: '2026-11-01T12:00:00Z',
      },
    ];

    const renderQuizList = () => {
      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          class_name: 'Year 5 SHS',
          quizzes: mockQuizzesList,
        }),
      });

      return render(
        <MemoryRouter initialEntries={['/student/quizzes']}>
          <StudentQuizList />
        </MemoryRouter>
      );
    };

    it('defaults to "To do" segmented tab, showing available, in-progress and upcoming sorted by closing time', async () => {
      renderQuizList();

      await waitFor(() => {
        expect(screen.getByTestId('tab-todo')).toHaveAttribute('aria-pressed', 'true');
      });

      const cards = screen.getAllByTestId(/^quiz-card-/);
      expect(cards).toHaveLength(3); // 3 items in To do: History of Magic, Herbology, Astronomy

      // Herbology (closes Nov 19) appears before History of Magic (closes Nov 20)
      expect(cards[0]).toHaveTextContent('Herbology Practical');
      expect(cards[1]).toHaveTextContent('History of Magic Quiz');
      expect(cards[2]).toHaveTextContent('Astronomy Midterm');

      // Card structure: title, subject, teacher, closing time, one meta line, one button
      expect(screen.getByTestId('quiz-teacher-1')).toHaveTextContent('By Prof. Binns');
      expect(screen.getByTestId('quiz-subject-1')).toHaveTextContent('History of Magic');
      expect(screen.getByTestId('quiz-meta-1')).toHaveTextContent('30 min • 1 section • 2 attempts left');
      expect(screen.getByTestId('quiz-action-btn-1')).toHaveTextContent('Read instructions and start');

      // In-progress button says "Resume"
      expect(screen.getByTestId('quiz-action-btn-2')).toHaveTextContent('Resume');
      expect(screen.getByTestId('quiz-action-btn-2')).toHaveAttribute('href', '/student/take/555');
    });

    it('switches to "Done" tab to show completed quizzes', async () => {
      renderQuizList();

      await waitFor(() => {
        expect(screen.getByTestId('tab-done')).toBeInTheDocument();
      });

      fireEvent.click(screen.getByTestId('tab-done'));
      expect(screen.getByTestId('tab-done')).toHaveAttribute('aria-pressed', 'true');

      const cards = screen.getAllByTestId(/^quiz-card-/);
      expect(cards).toHaveLength(1);
      expect(cards[0]).toHaveTextContent('Defense Against Dark Arts Completed');
    });

    it('switches to "Expired" tab to show past deadline quizzes', async () => {
      renderQuizList();

      await waitFor(() => {
        expect(screen.getByTestId('tab-expired')).toBeInTheDocument();
      });

      fireEvent.click(screen.getByTestId('tab-expired'));
      expect(screen.getByTestId('tab-expired')).toHaveAttribute('aria-pressed', 'true');

      const cards = screen.getAllByTestId(/^quiz-card-/);
      expect(cards).toHaveLength(1);
      expect(cards[0]).toHaveTextContent('Potions First Week Assessment');
    });

    it('filters quizzes by search term (title, subject, or teacher)', async () => {
      renderQuizList();

      await waitFor(() => {
        expect(screen.getByTestId('quiz-search-input')).toBeInTheDocument();
      });

      const searchInput = screen.getByTestId('quiz-search-input');

      // Search by teacher name
      fireEvent.change(searchInput, { target: { value: 'Binns' } });
      expect(screen.getAllByTestId(/^quiz-card-/)).toHaveLength(1);
      expect(screen.getByText('History of Magic Quiz')).toBeInTheDocument();

      // Clear search
      fireEvent.change(searchInput, { target: { value: '' } });
      expect(screen.getAllByTestId(/^quiz-card-/)).toHaveLength(3);
    });

    it('uses the shared empty state when search returns no quizzes', async () => {
      renderQuizList();

      const searchInput = await screen.findByTestId('quiz-search-input');
      fireEvent.change(searchInput, { target: { value: 'No matching quiz' } });

      expect(screen.getByRole('region', { name: 'No quizzes found' })).toBeInTheDocument();
      expect(screen.queryAllByTestId(/^quiz-card-/)).toHaveLength(0);
    });

    it('announces the loading state and renders assessment skeletons', () => {
      global.fetch = vi.fn().mockReturnValue(new Promise(() => {}));

      render(
        <MemoryRouter>
          <StudentQuizList />
        </MemoryRouter>
      );

      expect(screen.getByRole('status', { name: 'Loading quizzes' })).toHaveAttribute(
        'aria-busy',
        'true',
      );
      expect(screen.getByTestId('quiz-list-loading')).toBeInTheDocument();
    });

    it('shows a retry action without a false empty state when quiz loading fails', async () => {
      global.fetch = vi.fn().mockRejectedValue(new Error('Network unavailable'));

      render(
        <MemoryRouter>
          <StudentQuizList />
        </MemoryRouter>
      );

      expect(await screen.findByTestId('student-quiz-list-error')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument();
      expect(screen.queryByRole('region', { name: 'No quizzes found' })).not.toBeInTheDocument();
    });
  });

  describe('Route Redirects (/student/assignments & /student/progress)', () => {
    it('redirects /student/assignments to /student/quizzes in SPA', async () => {
      // Mock auth to be student
      global.fetch = vi.fn().mockImplementation((url) => {
        if (url.includes('/api/v1/student/quizzes/')) {
          return Promise.resolve({
            ok: true,
            status: 200,
            json: async () => ({ class_name: 'Year 5', quizzes: [] }),
          });
        }
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({}),
        });
      });

      render(
        <MemoryRouter initialEntries={['/student/assignments']}>
          <Routes>
            <Route path="/student/assignments" element={<StudentQuizList />} />
            <Route path="/student/quizzes" element={<StudentQuizList />} />
          </Routes>
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.getByRole('heading', { level: 1, name: /Quizzes/i })).toBeInTheDocument();
      });
    });
  });
});
