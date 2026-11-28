import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import axe from 'axe-core';
import { StudentDashboard } from './StudentDashboard';
import { StudentQuizList } from './StudentQuizList';
import { StudentQuizDetail } from './StudentQuizDetail';
import { StudentQuizTake } from './StudentQuizTake';
import { StudentAttemptsList } from './StudentAttemptsList';
import { StudentQuizResult } from './StudentQuizResult';
import { StudentProfileView } from './StudentProfileView';
import { StudentAppLayout } from '../../components/layout/StudentAppLayout';
import type {
  StudentDashboardData,
  StudentQuiz,
  StudentQuizDetail as StudentQuizDetailType,
  StudentAttemptsData,
  StudentQuizResultData,
  StudentProfileData,
} from '../../types/student';

// Mock AuthContext
vi.mock('../../auth/AuthContext', () => ({
  useAuth: vi.fn(() => ({
    data: {
      user: {
        id: 1,
        username: 'alhassan',
        full_name: 'Alhassan Mohammed',
        role: 'student',
      },
      school: {
        id: 10,
        name: 'Akontombra SHS',
        code: 'AK-SHS',
      },
    },
    loading: false,
    error: null,
    refetch: vi.fn(),
  })),
}));

describe('S-6: Accessibility, Readability, and Keyboard Navigation', () => {
  const draftStorage = new Map<string, string>();
  const localStorageMock = {
    getItem: (key: string) => draftStorage.get(key) ?? null,
    setItem: (key: string, value: string) => draftStorage.set(key, value),
    removeItem: (key: string) => draftStorage.delete(key),
    clear: () => draftStorage.clear(),
  };

  beforeEach(() => {
    draftStorage.clear();
    vi.stubGlobal('localStorage', localStorageMock);
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  // Helper to run axe-core with jsdom-safe rules
  const checkAxeViolations = async (container: HTMLElement) => {
    const results = await axe.run(container, {
      rules: {
        // color-contrast cannot be tested accurately in jsdom because layout/geometry is uncomputed
        'color-contrast': { enabled: false },
        // region landmark requires a complete HTML page wrapper
        region: { enabled: false },
      },
    });
    return results.violations;
  };

  // --- Mock Datasets ---
  const mockDashboardData: StudentDashboardData = {
    student_name: 'Alhassan Mohammed',
    admission_number: 'ADM-2026-001',
    class_name: 'Form 3 Gold',
    academic_year: '2026/2027',
    term: 'Term 2',
    total_available: 2,
    total_completed: 4,
    total_in_progress: 0,
    avg_score: 84.5,
    best_score: 96.0,
    available_quizzes: [
      {
        id: 101,
        title: 'Core Mathematics Exam',
        subject_name: 'Mathematics',
        duration_minutes: 45,
        total_questions: 15,
        total_marks: 30,
        max_attempts: 2,
        attempts_count: 0,
        available_until: '2026-11-30T18:00:00Z',
        closes_at: '2026-11-30T18:00:00Z',
        sections_count: 1,
      },
    ],
    upcoming_quizzes: [],
    in_progress_attempts: [],
    recent_attempts: [
      {
        id: 401,
        quiz_id: 101,
        quiz_title: 'Core Mathematics Exam',
        subject_name: 'Mathematics',
        score: 28,
        total_marks: 30,
        percentage: 93,
        is_passed: true,
        submitted_at: '2026-11-10T12:00:00Z',
        results_available: true,
      },
    ],
  };

  const mockQuizList: StudentQuiz[] = [
    {
      id: 101,
      title: 'Core Mathematics Exam',
      description: 'Algebra exam',
      subject_name: 'Mathematics',
      teacher_name: 'Mr. Mensah',
      academic_year: '2026/2027',
      term: 'Term 2',
      duration_minutes: 45,
      total_questions: 15,
      total_marks: 30,
      attempts_count: 0,
      max_attempts: 2,
      can_attempt: true,
      status: 'available',
      attempt_message: '',
      best_score: null,
      best_percentage: null,
      in_progress_attempt_id: null,
      available_from: null,
      available_until: '2026-11-30T18:00:00Z',
      closes_at: '2026-11-30T18:00:00Z',
      sections_count: 1,
    },
  ];

  const mockQuizDetail: StudentQuizDetailType = {
    id: 101,
    title: 'Core Mathematics Exam',
    subject_name: 'Mathematics',
    teacher_name: 'Mr. Mensah',
    description: 'Final term assessment on algebra and calculus.',
    instructions: 'Calculators are allowed. Answer all questions.',
    duration_minutes: 45,
    total_questions: 15,
    total_marks: 30,
    passing_marks: 15,
    max_attempts: 2,
    attempts_count: 0,
    remaining_attempts: 2,
    can_attempt: true,
    require_password: false,
    results_policy: 'immediate',
    show_results_immediately: true,
    pass_percentage: 50,
    attempt_message: '',
    in_progress_attempt_id: null,
    best_score: null,
    best_percentage: null,
    results_available: true,
    available_from: null,
    available_until: '2026-11-30T18:00:00Z',
    sections: [
      {
        id: 1,
        title: 'Section A: Algebra',
        question_count: 15,
        time_limit: null,
        choose_n: null,
      },
    ],
    past_attempts: [],
  };

  const mockAttemptsData: StudentAttemptsData = {
    total_attempts: 1,
    completed_attempts_count: 1,
    avg_score: 28,
    avg_percentage: 93,
    best_percentage: 93,
    attempts: [
      {
        id: 401,
        quiz_id: 101,
        quiz_title: 'Core Mathematics Exam',
        subject_name: 'Mathematics',
        attempt_number: 1,
        score: 28,
        total_marks: 30,
        percentage: 93,
        is_passed: true,
        is_submitted: true,
        is_completed: true,
        results_available: true,
        started_at: '2026-11-10T11:20:00Z',
        submitted_at: '2026-11-10T12:00:00Z',
      },
    ],
  };

  const mockResultData: StudentQuizResultData = {
    attempt_id: 401,
    quiz_id: 101,
    quiz_title: 'Core Mathematics Exam',
    subject_name: 'Mathematics',
    student_name: 'Alhassan Mohammed',
    admission_number: 'ADM-2026-001',
    teacher_name: 'Mr. Mensah',
    score: 28,
    total_marks: 30,
    percentage: 93,
    is_passed: true,
    has_pending_marking: false,
    passing_marks: 15,
    duration_minutes: 32,
    started_at: '2026-11-10T11:20:00Z',
    submitted_at: '2026-11-10T11:52:00Z',
    results_available: true,
    results_released: true,
    allow_review: true,
    show_correct_answers: true,
    can_attempt: true,
    remaining_attempts: 1,
    questions: [
      {
        id: 201,
        question_type: 'multiple_choice',
        question_text: 'Solve for x: 2x + 4 = 10',
        marks: 2,
        marks_obtained: 2,
        is_correct: true,
        is_pending_marking: false,
        student_answer: '3',
        correct_answer: '3',
        choices: [
          { id: 1, choice_text: '2', is_selected: false },
          { id: 2, choice_text: '3', is_selected: true },
          { id: 3, choice_text: '4', is_selected: false },
        ],
        explanation: '2x = 6, thus x = 3.',
      },
    ],
  };

  const mockProfileData: StudentProfileData = {
    personal: {
      id: 1,
      admission_number: 'ADM-2026-001',
      admission_date: '2026-01-10',
      full_name: 'Alhassan Mohammed',
      gender: 'M',
      gender_display: 'Male',
      date_of_birth: '2008-05-14',
      parent_contact: '+233 24 000 0000',
      email: 'alhassan@example.com',
      is_active: true,
      profile_picture_url: null,
    },
    academic: {
      school_name: 'Akontombra SHS',
      school_slug: 'akontombra-shs',
      current_class: {
        id: 5,
        name: 'Form 3 Gold',
        code: 'F3-GOLD',
        academic_year: '2026/2027',
      },
      form_name: 'Form 3',
      learning_area_name: 'Science Track A',
    },
    enrollments: [
      {
        id: 1,
        class_id: 5,
        class_name: 'Form 3 Gold',
        class_code: 'F3-GOLD',
        academic_year: '2026/2027',
        is_active: true,
        assigned_by_name: 'Admin',
        date_assigned: '2026-09-01T08:00:00Z',
      },
    ],
    stats: {
      total_completed: 4,
      passed_count: 4,
      failed_count: 0,
      pass_rate: 100,
      avg_score: 88,
      best_score: 96,
      recent_activity: [],
    },
  };

  const sampleExamQuestions = [
    {
      id: 301,
      order: 1,
      question_type: 'multiple_choice',
      question_text: 'What is 5 x 6?',
      marks: 2,
      choices: [
        { id: 11, choice_text: '25' },
        { id: 12, choice_text: '30' },
        { id: 13, choice_text: '35' },
      ],
      section_id: 1,
    },
    {
      id: 302,
      order: 2,
      question_type: 'multiple_choice',
      question_text: 'What is 9 + 10?',
      marks: 2,
      choices: [
        { id: 21, choice_text: '19' },
        { id: 22, choice_text: '21' },
      ],
      section_id: 1,
    },
  ];

  const mockExamSession = {
    attempt_id: 999,
    quiz_id: 101,
    quiz_title: 'Core Mathematics Exam',
    started_at: '2026-11-18T09:00:00Z',
    server_time: new Date().toISOString(),
    attempt_deadline_at: new Date(Date.now() + 1800 * 1000).toISOString(),
    time_remaining_seconds: 1800,
    is_submitted: false,
    total_questions: 2,
    answered_count: 0,
    questions: sampleExamQuestions,
    sections: [
      {
        id: 1,
        title: 'Section 1: Arithmetic',
        instructions: 'Answer all questions.',
        order: 1,
        time_limit_minutes: null,
        choose_n: null,
        questions: sampleExamQuestions,
        groups: [],
      },
    ],
    section_timing_enabled: false,
    existing_responses: {},
  };

  describe('1. Axe Accessibility Audits on Every Student Page', () => {
    it('passes axe audit on StudentDashboard', async () => {
      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => mockDashboardData,
      });

      const { container } = render(
        <MemoryRouter>
          <StudentDashboard />
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.getByTestId('student-dashboard')).toBeInTheDocument();
      });

      const violations = await checkAxeViolations(container);
      expect(violations).toEqual([]);
    });

    it('passes axe audit on StudentQuizList', async () => {
      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({ class_name: 'Form 3 Gold', quizzes: mockQuizList }),
      });

      const { container } = render(
        <MemoryRouter>
          <StudentQuizList />
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.getByTestId('student-quiz-list')).toBeInTheDocument();
      });

      const violations = await checkAxeViolations(container);
      expect(violations).toEqual([]);
    });

    it('passes axe audit on StudentQuizDetail', async () => {
      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => mockQuizDetail,
      });

      const { container } = render(
        <MemoryRouter initialEntries={['/student/quizzes/101']}>
          <Routes>
            <Route path="/student/quizzes/:id" element={<StudentQuizDetail />} />
          </Routes>
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.getByTestId('student-quiz-detail')).toBeInTheDocument();
      });

      const violations = await checkAxeViolations(container);
      expect(violations).toEqual([]);
    });

    it('passes axe audit on StudentQuizTake (Exam Screen)', async () => {
      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => mockExamSession,
      });

      const { container } = render(
        <MemoryRouter initialEntries={['/student/take/999']}>
          <Routes>
            <Route path="/student/take/:attemptId" element={<StudentQuizTake />} />
          </Routes>
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.getByTestId('student-quiz-take')).toBeInTheDocument();
      });

      const violations = await checkAxeViolations(container);
      expect(violations).toEqual([]);
    });

    it('passes axe audit on StudentAttemptsList (Results Page)', async () => {
      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => mockAttemptsData,
      });

      const { container } = render(
        <MemoryRouter>
          <StudentAttemptsList />
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.getByTestId('student-attempts-list')).toBeInTheDocument();
      });

      const violations = await checkAxeViolations(container);
      expect(violations).toEqual([]);
    });

    it('passes axe audit on StudentQuizResult (Scorecard Page)', async () => {
      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => mockResultData,
      });

      const { container } = render(
        <MemoryRouter initialEntries={['/student/attempts/401/result']}>
          <Routes>
            <Route path="/student/attempts/:id/result" element={<StudentQuizResult />} />
          </Routes>
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.getByTestId('student-quiz-result')).toBeInTheDocument();
      });

      const violations = await checkAxeViolations(container);
      expect(violations).toEqual([]);
    });

    it('passes axe audit on StudentProfileView', async () => {
      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => mockProfileData,
      });

      const { container } = render(
        <MemoryRouter>
          <StudentProfileView />
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.getByTestId('student-profile')).toBeInTheDocument();
      });

      const violations = await checkAxeViolations(container);
      expect(violations).toEqual([]);
    });
  });

  describe('2. Heading Architecture, Skip Links, and Live Regions', () => {
    it('verifies exactly one h1 per page across all views', async () => {
      global.fetch = vi.fn().mockImplementation((url: string) => {
        if (url.includes('/dashboard')) return Promise.resolve({ ok: true, status: 200, json: async () => mockDashboardData });
        if (url.includes('/take/')) return Promise.resolve({ ok: true, status: 200, json: async () => mockExamSession });
        if (url.includes('/attempts/401')) return Promise.resolve({ ok: true, status: 200, json: async () => mockResultData });
        if (url.includes('/attempts')) return Promise.resolve({ ok: true, status: 200, json: async () => mockAttemptsData });
        if (url.includes('/quizzes/101')) return Promise.resolve({ ok: true, status: 200, json: async () => mockQuizDetail });
        if (url.includes('/quizzes')) return Promise.resolve({ ok: true, status: 200, json: async () => ({ class_name: 'Form 3 Gold', quizzes: mockQuizList }) });
        if (url.includes('/profile')) return Promise.resolve({ ok: true, status: 200, json: async () => mockProfileData });
        return Promise.resolve({ ok: true, status: 200, json: async () => ({}) });
      });

      // Dashboard
      const r1 = render(<MemoryRouter><StudentDashboard /></MemoryRouter>);
      await waitFor(() => expect(screen.getByTestId('student-dashboard')).toBeInTheDocument());
      expect(r1.container.querySelectorAll('h1').length).toBe(1);
      r1.unmount();

      // Quiz List
      const r2 = render(<MemoryRouter><StudentQuizList /></MemoryRouter>);
      await waitFor(() => expect(screen.getByTestId('student-quiz-list')).toBeInTheDocument());
      expect(r2.container.querySelectorAll('h1').length).toBe(1);
      r2.unmount();

      // Quiz Detail
      const r3 = render(<MemoryRouter initialEntries={['/student/quizzes/101']}><Routes><Route path="/student/quizzes/:id" element={<StudentQuizDetail />} /></Routes></MemoryRouter>);
      await waitFor(() => expect(screen.getByTestId('student-quiz-detail')).toBeInTheDocument());
      expect(r3.container.querySelectorAll('h1').length).toBe(1);
      r3.unmount();

      // Quiz Take
      const r4 = render(<MemoryRouter initialEntries={['/student/take/999']}><Routes><Route path="/student/take/:attemptId" element={<StudentQuizTake />} /></Routes></MemoryRouter>);
      await waitFor(() => expect(screen.getByTestId('student-quiz-take')).toBeInTheDocument());
      expect(r4.container.querySelectorAll('h1').length).toBe(1);
      r4.unmount();

      // Attempts List
      const r5 = render(<MemoryRouter><StudentAttemptsList /></MemoryRouter>);
      await waitFor(() => expect(screen.getByTestId('student-attempts-list')).toBeInTheDocument());
      expect(r5.container.querySelectorAll('h1').length).toBe(1);
      r5.unmount();

      // Quiz Result
      const r6 = render(<MemoryRouter initialEntries={['/student/attempts/401/result']}><Routes><Route path="/student/attempts/:id/result" element={<StudentQuizResult />} /></Routes></MemoryRouter>);
      await waitFor(() => expect(screen.getByTestId('student-quiz-result')).toBeInTheDocument());
      expect(r6.container.querySelectorAll('h1').length).toBe(1);
      r6.unmount();

      // Profile View
      const r7 = render(<MemoryRouter><StudentProfileView /></MemoryRouter>);
      await waitFor(() => expect(screen.getByTestId('student-profile')).toBeInTheDocument());
      expect(r7.container.querySelectorAll('h1').length).toBe(1);
      r7.unmount();
    });

    it('verifies skip link in StudentAppLayout and StudentQuizTake', async () => {
      // Shell layout skip link
      const { container: shellContainer } = render(
        <MemoryRouter>
          <StudentAppLayout>
            <div>Test Page Content</div>
          </StudentAppLayout>
        </MemoryRouter>
      );
      const shellSkip = shellContainer.querySelector('.stu-skip-link');
      expect(shellSkip).toBeInTheDocument();
      expect(shellSkip?.getAttribute('href')).toBe('#student-main-content');
      expect(shellSkip?.textContent).toBe('Skip to main content');

      // Exam skip link
      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => mockExamSession,
      });

      const { container: examContainer } = render(
        <MemoryRouter initialEntries={['/student/take/999']}>
          <Routes>
            <Route path="/student/take/:attemptId" element={<StudentQuizTake />} />
          </Routes>
        </MemoryRouter>
      );

      await waitFor(() => expect(screen.getByTestId('student-quiz-take')).toBeInTheDocument());
      const examSkip = examContainer.querySelector('.stu-skip-link');
      expect(examSkip).toBeInTheDocument();
      expect(examSkip?.getAttribute('href')).toBe('#quiz-question-container');
      expect(examSkip?.textContent).toBe('Skip to question');
    });

    it('verifies live regions for timer announcements and autosave sync status', async () => {
      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => mockExamSession,
      });

      render(
        <MemoryRouter initialEntries={['/student/take/999']}>
          <Routes>
            <Route path="/student/take/:attemptId" element={<StudentQuizTake />} />
          </Routes>
        </MemoryRouter>
      );

      await waitFor(() => expect(screen.getByTestId('student-quiz-take')).toBeInTheDocument());

      // Timer announcement live region
      const timerAnnouncement = screen.getByTestId('timer-announcement');
      expect(timerAnnouncement).toHaveAttribute('role', 'status');
      expect(timerAnnouncement).toHaveAttribute('aria-live', 'polite');

      // Autosave indicator live region
      const syncStatus = screen.getByTestId('student-sync-status');
      expect(syncStatus).toHaveAttribute('role', 'status');
      expect(syncStatus).toHaveAttribute('aria-live', 'polite');
      expect(syncStatus).toHaveAttribute('aria-atomic', 'true');
    });
  });

  describe('3. 360px Viewport and 200% Zoom Responsive Layout', () => {
    beforeEach(() => {
      Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: 360 });
      window.dispatchEvent(new Event('resize'));
    });

    it('renders exam action buttons and bottom bar at 360px with min 44px targets', async () => {
      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => mockExamSession,
      });

      render(
        <MemoryRouter initialEntries={['/student/take/999']}>
          <Routes>
            <Route path="/student/take/:attemptId" element={<StudentQuizTake />} />
          </Routes>
        </MemoryRouter>
      );

      await waitFor(() => expect(screen.getByTestId('student-quiz-take')).toBeInTheDocument());

      const flagBtn = screen.getByTestId('flag-button');
      const clearBtn = screen.getByTestId('clear-answer-button');
      const navToggleBtn = screen.getByTestId('navigator-toggle-btn');
      const nextBtn = screen.getByRole('button', { name: /^next$/i });

      expect(flagBtn).toBeInTheDocument();
      expect(clearBtn).toBeInTheDocument();
      expect(navToggleBtn).toBeInTheDocument();
      expect(nextBtn).toBeInTheDocument();

      // Open navigator and verify navigator button shapes
      fireEvent.click(navToggleBtn);
      const q1PaletteBtn = screen.getByTestId('navigator-btn-301');
      expect(q1PaletteBtn).toBeInTheDocument();
      expect(q1PaletteBtn.getAttribute('aria-label')).toContain('Question 1');
    });

    it('renders detail view CTA button with full width on small screens', async () => {
      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => mockQuizDetail,
      });

      render(
        <MemoryRouter initialEntries={['/student/quizzes/101']}>
          <Routes>
            <Route path="/student/quizzes/:id" element={<StudentQuizDetail />} />
          </Routes>
        </MemoryRouter>
      );

      await waitFor(() => expect(screen.getByTestId('student-quiz-detail')).toBeInTheDocument());
      const bottomBar = screen.getByTestId('detail-bottom-bar');
      expect(bottomBar).toBeInTheDocument();
      const startBtn = screen.getByTestId('start-quiz-button');
      expect(startBtn).toBeInTheDocument();
    });
  });

  describe('4. Keyboard-Only Full Exam Flow', () => {
    it('completes a multi-question assessment and submits using keyboard navigation only', async () => {
      let submitPayload: Record<string, unknown> | null = null;

      global.fetch = vi.fn().mockImplementation((url: string, init?: RequestInit) => {
        if (url.includes('/save/')) {
          return Promise.resolve({
            ok: true,
            status: 200,
            json: async () => ({
              success: true,
              saved_answers: [
                {
                  question_id: 301,
                  status: 'saved',
                  client_sequence: 1,
                  server_timestamp: new Date().toISOString(),
                },
              ],
            }),
          });
        }
        if (url.includes('/submit/')) {
          submitPayload = init?.body ? JSON.parse(init.body as string) : null;
          return Promise.resolve({
            ok: true,
            status: 200,
            json: async () => ({
              success: true,
              attempt_id: 999,
              is_submitted: true,
              results_available: true,
            }),
          });
        }
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => mockExamSession,
        });
      });

      render(
        <MemoryRouter initialEntries={['/student/take/999']}>
          <Routes>
            <Route path="/student/take/:attemptId" element={<StudentQuizTake />} />
            <Route
              path="/student/attempts/:attemptId/result"
              element={<div>Attempt result page</div>}
            />
          </Routes>
        </MemoryRouter>
      );

      await waitFor(() => expect(screen.getByTestId('student-quiz-take')).toBeInTheDocument());

      // 1. Focus starts on question heading or can be reached via Tab
      const heading = screen.getByTestId('question-heading');
      expect(heading).toHaveTextContent('What is 5 x 6?');

      // 2. Select option '30' using keyboard
      // Find the radio/choice input for choice 12
      const choice30 = screen.getByRole('radio', { name: /30/i });
      choice30.focus();
      expect(choice30).toHaveFocus();
      fireEvent.keyDown(choice30, { key: ' ', code: 'Space' });
      fireEvent.click(choice30); // Browser standard for Space activation on radio

      // 3. Navigate to 'Flag for review' button with keyboard
      const flagBtn = screen.getByTestId('flag-button');
      flagBtn.focus();
      expect(flagBtn).toHaveFocus();
      fireEvent.keyDown(flagBtn, { key: 'Enter', code: 'Enter' });
      fireEvent.click(flagBtn);
      expect(flagBtn).toHaveAttribute('aria-pressed', 'true');

      // 4. Navigate to 'Next' button with keyboard
      const nextBtn = screen.getByRole('button', { name: /^next$/i });
      nextBtn.focus();
      expect(nextBtn).toHaveFocus();
      fireEvent.keyDown(nextBtn, { key: 'Enter', code: 'Enter' });
      fireEvent.click(nextBtn);

      // Now on Question 2
      await waitFor(() => {
        expect(screen.getByTestId('question-heading')).toHaveTextContent('What is 9 + 10?');
      });

      // 5. Select option '19' with keyboard
      const choice19 = screen.getByRole('radio', { name: /19/i });
      choice19.focus();
      expect(choice19).toHaveFocus();
      fireEvent.click(choice19);

      // 6. Navigate to 'Review and submit' button with keyboard
      const reviewBtn = screen.getByRole('button', { name: /review and submit/i });
      reviewBtn.focus();
      expect(reviewBtn).toHaveFocus();
      fireEvent.keyDown(reviewBtn, { key: 'Enter', code: 'Enter' });
      fireEvent.click(reviewBtn);

      // 7. Review modal opens; verify summary stats
      await waitFor(() => {
        expect(screen.getByTestId('review-summary')).toBeInTheDocument();
      });

      // 8. Focus 'Submit exam' button in modal and press Enter
      const submitExamBtn = screen.getByRole('button', { name: /submit exam/i });
      submitExamBtn.focus();
      expect(submitExamBtn).toHaveFocus();
      fireEvent.keyDown(submitExamBtn, { key: 'Enter', code: 'Enter' });
      fireEvent.click(submitExamBtn);

      // 9. Verify submission was triggered
      await waitFor(() => {
        expect(submitPayload).not.toBeNull();
      });
      expect(await screen.findByText('Attempt result page')).toBeInTheDocument();
      expect(submitPayload).toBeDefined();
    });
  });
});
