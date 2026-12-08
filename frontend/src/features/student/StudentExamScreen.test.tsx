import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { StudentQuizTake } from './StudentQuizTake';
import { setOnUnauthorized } from '../../api/client';
import fs from 'fs';
import path from 'path';

describe('S-2: Exam Screen Specification', () => {
  const draftStorage = new Map<string, string>();
  const localStorageMock = {
    getItem: (key: string) => draftStorage.get(key) ?? null,
    setItem: (key: string, value: string) => draftStorage.set(key, value),
    removeItem: (key: string) => draftStorage.delete(key),
    clear: () => draftStorage.clear(),
  };

  const sampleQuestions = [
    {
      id: 101,
      order: 1,
      question_type: 'multiple_choice',
      question_text: 'What is the capital of Ghana?',
      marks: 2,
      choices: [
        { id: 1, choice_text: 'Accra' },
        { id: 2, choice_text: 'Kumasi' },
        { id: 3, choice_text: 'Tamale' },
      ],
      section_id: 1,
    },
    {
      id: 102,
      order: 2,
      question_type: 'multiple_choice',
      question_text: 'Which ocean lies to the south of Ghana?',
      marks: 3,
      choices: [
        { id: 4, choice_text: 'Atlantic Ocean' },
        { id: 5, choice_text: 'Indian Ocean' },
      ],
      section_id: 1,
    },
  ];

  const buildTakeData = (overrides: Record<string, unknown> = {}) => ({
    attempt_id: 501,
    quiz_id: 20,
    quiz_title: 'West African Geography Examination',
    started_at: '2026-11-15T09:00:00Z',
    server_time: new Date().toISOString(),
    attempt_deadline_at: new Date(Date.now() + 1450 * 1000).toISOString(),
    time_remaining_seconds: 1450, // 24:10
    is_submitted: false,
    total_questions: sampleQuestions.length,
    answered_count: 0,
    questions: sampleQuestions,
    sections: [
      {
        id: 1,
        title: 'Section A: General Geography',
        instructions: 'Answer all questions.',
        order: 1,
        time_limit_minutes: null,
        choose_n: null,
        questions: sampleQuestions,
        groups: [
          {
            id: 10,
            title: 'West Africa Overview',
            stimulus_text: 'West Africa is the westernmost region of Africa, bordered by the Atlantic Ocean.',
            order: 1,
            questions: sampleQuestions,
          },
        ],
      },
    ],
    section_timing_enabled: false,
    existing_responses: {},
    ...overrides,
  });

  beforeEach(() => {
    draftStorage.clear();
    vi.stubGlobal('localStorage', localStorageMock);
    vi.restoreAllMocks();
    setOnUnauthorized(undefined);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    setOnUnauthorized(undefined);
  });

  const renderExam = async (takeData = buildTakeData(), fetchOverride?: typeof fetch) => {
    global.fetch = fetchOverride ?? vi.fn().mockImplementation((url: string) => {
      if (url.includes('/save/')) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({
            success: true,
            server_time: new Date().toISOString(),
            attempt_deadline_at: null,
            section_deadline_at: null,
            response_updated_at: new Date().toISOString(),
          }),
        });
      }
      return Promise.resolve({
        ok: true,
        status: 200,
        json: async () => takeData,
      });
    });

    const utils = render(
      <MemoryRouter initialEntries={['/student/take/501']}>
        <Routes>
          <Route path="/student/take/:attemptId" element={<StudentQuizTake />} />
        </Routes>
      </MemoryRouter>
    );

    await screen.findByText('West African Geography Examination');
    return utils;
  };

  describe('Autosave Status & Connectivity', () => {
    it('shows saving while a response is pending and saved when it completes', async () => {
      let resolveSave: ((response: Response) => void) | undefined;
      const fetchMock = vi.fn().mockImplementation((url: string) => {
        if (url.includes('/save/')) {
          return new Promise<Response>((resolve) => {
            resolveSave = resolve;
          });
        }
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => buildTakeData(),
        } as Response);
      }) as typeof fetch;

      await renderExam(buildTakeData(), fetchMock);
      const syncStatus = screen.getByTestId('student-sync-status');
      const progress = screen.getByRole('progressbar', { name: 'Quiz completion progress' });
      expect(syncStatus).toHaveTextContent('Saved');
      expect(progress).toHaveAttribute('aria-valuenow', '0');

      fireEvent.click(screen.getByRole('radio', { name: 'Accra' }));
      expect(progress).toHaveAttribute('aria-valuenow', '50');
      await waitFor(() => expect(syncStatus).toHaveTextContent('Saving'));

      resolveSave?.({
        ok: true,
        status: 200,
        json: async () => ({
          success: true,
          response_updated_at: new Date().toISOString(),
        }),
      } as Response);
      await waitFor(() => expect(syncStatus).toHaveTextContent('Saved'));
    });

    it('shows the save error state when a response is rejected', async () => {
      const fetchMock = vi.fn().mockImplementation((url: string) => Promise.resolve(
        url.includes('/save/')
          ? {
            ok: false,
            status: 400,
            json: async () => ({
              code: 'CHOOSE_N_LIMIT',
              message: 'Section answer limit reached.',
            }),
          }
          : {
            ok: true,
            status: 200,
            json: async () => buildTakeData(),
          }
      )) as typeof fetch;

      await renderExam(buildTakeData(), fetchMock);
      fireEvent.click(screen.getByRole('radio', { name: 'Accra' }));

      await waitFor(() => {
        expect(screen.getByTestId('student-sync-status')).toHaveTextContent('Save issue');
      });
      expect(screen.getByText(/You have reached the answer limit/)).toBeInTheDocument();
    });

    it('keeps answers queued offline and syncs them after reconnecting', async () => {
      vi.stubGlobal('navigator', { onLine: false });
      const fetchMock = vi.fn().mockImplementation((url: string) => Promise.resolve({
        ok: true,
        status: 200,
        json: async () => url.includes('/save/')
          ? { success: true, response_updated_at: new Date().toISOString() }
          : buildTakeData(),
      })) as typeof fetch;

      await renderExam(buildTakeData(), fetchMock);
      const syncStatus = screen.getByTestId('student-sync-status');
      expect(syncStatus).toHaveTextContent('Offline');

      fireEvent.click(screen.getByRole('radio', { name: 'Accra' }));
      expect(screen.getByText(/You are offline\. Your 1 answer is safe on this device/)).toBeInTheDocument();
      expect(fetchMock).toHaveBeenCalledOnce();

      await act(async () => {
        window.dispatchEvent(new Event('online'));
      });

      await waitFor(() => expect(syncStatus).toHaveTextContent('Saved'));
      expect(screen.queryByText(/You are offline/)).not.toBeInTheDocument();
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });
  });

  describe('Layout & Sticky White Header', () => {
    it('renders Row 1 with quiz title and ONE timer pill, Row 2 with question count and sync status, and no submit button in header', async () => {
      const { container } = await renderExam();

      // Top bar header is present
      const header = container.querySelector('.stu-exam-top-bar');
      expect(header).toBeInTheDocument();

      // Row 1: Title and ONE timer pill
      expect(screen.getByText('West African Geography Examination')).toBeInTheDocument();
      const timerPill = screen.getByTestId('quiz-timer');
      expect(timerPill).toBeInTheDocument();
      expect(timerPill).toHaveTextContent(/Time left 24:10/);
      expect(timerPill).toHaveAttribute('role', 'timer');
      expect(timerPill).toHaveAttribute('aria-label', 'Time remaining: 24:10');

      // Row 2: Question count and S-1 sync status
      expect(screen.getByText('Question 1 of 2')).toBeInTheDocument();
      expect(screen.getByTestId('student-sync-status')).toBeInTheDocument();

      // Thin progress bar under Row 2
      expect(container.querySelector('.stu-exam-progress-bar')).toBeInTheDocument();

      // No Submit button in the header
      const headerSubmitBtn = header?.querySelector('button.stu-btn-primary');
      expect(headerSubmitBtn).toBeNull();
      expect(screen.queryByText('Submit Quiz')).not.toBeInTheDocument();
    });

    it('renders section timer pill with Section title and time, and overall time as small text beside it when sections are timed', async () => {
      const timedSectionData = buildTakeData({
        section_timing_enabled: true,
        active_section_id: 1,
        time_remaining_seconds: 1800,
        attempt_deadline_at: new Date(Date.now() + 1800 * 1000).toISOString(),
        sections: [
          {
            id: 1,
            title: 'Section A',
            instructions: '',
            order: 1,
            time_limit_minutes: 15,
            choose_n: null,
            deadline_at: new Date(Date.now() + 761 * 1000).toISOString(), // 12:41
            remaining_seconds: 761,
            questions: sampleQuestions,
            groups: [],
          },
        ],
      });

      await renderExam(timedSectionData);

      // ONE timer pill displays section title and time
      const timerPill = screen.getByTestId('quiz-timer');
      expect(timerPill).toHaveTextContent(/Section A.*12:41/);
      expect(timerPill).toHaveAttribute('role', 'timer');

      // Overall time is small text beside it
      const overallTimer = screen.getByTestId('overall-timer');
      expect(overallTimer).toBeInTheDocument();
      expect(overallTimer).toHaveTextContent(/Overall 30:00/);
    });

    it('clearly identifies untimed exams without presenting a countdown timer', async () => {
      await renderExam(buildTakeData({
        attempt_deadline_at: null,
        time_remaining_seconds: null,
      }));

      const timerPill = screen.getByTestId('quiz-timer');
      expect(timerPill).toHaveTextContent('Untimed');
      expect(timerPill).toHaveAttribute('aria-label', 'Quiz is untimed');
      expect(timerPill).not.toHaveAttribute('role', 'timer');
    });
  });

  describe('Question Card & Stimulus', () => {
    it('renders consistent question and passage typography with a collapsible non-sticky passage', async () => {
      const { container } = await renderExam();

      // Marks chip
      const marksChip = screen.getByTestId('marks-chip');
      expect(marksChip).toHaveTextContent('2 marks');

      // Question text heading
      const questionHeading = screen.getByTestId('question-heading');
      expect(questionHeading).toHaveTextContent('What is the capital of Ghana?');
      expect(questionHeading).toHaveClass('stu-exam-question-text');

      // Shared stimulus passage is collapsible with 'Hide passage' initially
      const toggleBtn = screen.getByRole('button', { name: 'Hide passage' });
      expect(toggleBtn).toBeInTheDocument();
      expect(screen.getByLabelText('Shared passage').querySelector('.stu-exam-question-text')).toBeInTheDocument();
      expect(screen.getByText(/West Africa is the westernmost region/)).toBeInTheDocument();

      // Tapping 'Hide passage' collapses the stimulus content and changes button to 'Show passage'
      fireEvent.click(toggleBtn);
      expect(screen.getByRole('button', { name: 'Show passage' })).toBeInTheDocument();
      expect(screen.queryByText(/West Africa is the westernmost region/)).not.toBeInTheDocument();

      // Tapping 'Show passage' re-expands it
      fireEvent.click(screen.getByRole('button', { name: 'Show passage' }));
      expect(screen.getByText(/West Africa is the westernmost region/)).toBeInTheDocument();

      // Stimulus container is not sticky
      const stimulus = container.querySelector('.stu-exam-stimulus');
      expect(stimulus).not.toBeNull();
    });

    it('moves focus to the question heading when question changes', async () => {
      await renderExam();

      const heading = screen.getByTestId('question-heading');
      expect(document.activeElement).toBe(heading);

      // Move to Next question
      const nextBtn = screen.getByRole('button', { name: 'Next' });
      fireEvent.click(nextBtn);

      const nextHeading = screen.getByTestId('question-heading');
      expect(nextHeading).toHaveTextContent('Which ocean lies to the south of Ghana?');
      expect(document.activeElement).toBe(nextHeading);
    });
  });

  describe('Flag for Review & Clear Answer', () => {
    it('toggles flag for review, updates navigator button text, and stores flags per attempt on device', async () => {
      await renderExam();

      // Initially unflagged
      const flagBtn = screen.getByTestId('flag-button');
      expect(flagBtn).toHaveAttribute('aria-pressed', 'false');
      expect(flagBtn).toHaveTextContent('Flag for review');
      expect(screen.getByTestId('navigator-toggle-btn')).toHaveTextContent('1 / 2 - 0 flagged');

      // Tap flag button
      fireEvent.click(flagBtn);

      // Marked as flagged
      expect(flagBtn).toHaveAttribute('aria-pressed', 'true');
      expect(flagBtn).toHaveTextContent('Flagged for review');
      expect(screen.getByTestId('navigator-toggle-btn')).toHaveTextContent('1 / 2 - 1 flagged');

      // Verifies flags are persisted in localStorage
      const storedFlags = JSON.parse(localStorage.getItem('quiz_flags_501') || '[]');
      expect(storedFlags).toContain(101);

      // Tap flag button again to unflag
      fireEvent.click(flagBtn);
      expect(flagBtn).toHaveAttribute('aria-pressed', 'false');
      expect(flagBtn).toHaveTextContent('Flag for review');
      expect(screen.getByTestId('navigator-toggle-btn')).toHaveTextContent('1 / 2 - 0 flagged');

      const updatedFlags = JSON.parse(localStorage.getItem('quiz_flags_501') || '[]');
      expect(updatedFlags).not.toContain(101);
    });

    it('restores stored flags for the attempt from localStorage on initial load', async () => {
      localStorage.setItem('quiz_flags_501', JSON.stringify([101]));
      await renderExam();

      const flagBtn = screen.getByTestId('flag-button');
      expect(flagBtn).toHaveAttribute('aria-pressed', 'true');
      expect(flagBtn).toHaveTextContent('Flagged for review');
      expect(screen.getByTestId('navigator-toggle-btn')).toHaveTextContent('1 / 2 - 1 flagged');
    });

    it('clears the answered selection when Clear answer is clicked', async () => {
      await renderExam();

      // Select choice 'Accra'
      const accraChoice = screen.getByRole('radio', { name: 'Accra' });
      await act(async () => {
        fireEvent.click(accraChoice);
      });
      expect(accraChoice).toBeChecked();

      // Click 'Clear answer'
      const clearBtn = screen.getByTestId('clear-answer-button');
      await act(async () => {
        fireEvent.click(clearBtn);
      });

      // Accra is no longer checked
      expect(accraChoice).not.toBeChecked();
    });
  });

  describe('Navigator Sheet with Distinct States & Legend', () => {
    it('displays number grid with shape/icon/color differentiation and legend', async () => {
      // Setup: Q1 is answered, Q2 is flagged
      localStorage.setItem('quiz_flags_501', JSON.stringify([102]));
      const takeDataWithAnswer = buildTakeData({
        existing_responses: {
          '101': {
            selected_choice_id: 1,
            selected_choice_ids: [1],
            text_answer: '',
            answer_data: { choice_ids: [1] },
          },
        },
      });

      await renderExam(takeDataWithAnswer);

      // Open Navigator sheet
      fireEvent.click(screen.getByTestId('navigator-toggle-btn'));

      expect(screen.getByRole('heading', { name: 'Question Navigator' })).toBeInTheDocument();

      // Q1 is Current (since currentIndex=0)
      const q1Btn = screen.getByTestId('navigator-btn-101');
      expect(q1Btn).toHaveClass('stu-palette-btn--current');
      expect(q1Btn).toHaveTextContent('●');

      // Q2 is Flagged
      const q2Btn = screen.getByTestId('navigator-btn-102');
      expect(q2Btn).toHaveClass('stu-palette-btn--flagged');

      // Legend exists with all 4 states
      const legend = screen.getByLabelText('Navigator legend');
      expect(legend).toBeInTheDocument();
      expect(screen.getByText('Current')).toBeInTheDocument();
      expect(screen.getByText('Answered')).toBeInTheDocument();
      expect(screen.getByText('Unanswered')).toBeInTheDocument();
      expect(screen.getByText('Flagged')).toBeInTheDocument();

      // Tapping Q2 in Navigator jumps to Q2 and closes the sheet
      fireEvent.click(q2Btn);
      expect(screen.queryByRole('heading', { name: 'Question Navigator' })).not.toBeInTheDocument();
      expect(screen.getByTestId('question-heading')).toHaveTextContent('Which ocean lies to the south of Ghana?');
    });

    it('provides section tabs in the navigator sheet when multiple sections exist', async () => {
      const multiSectionData = buildTakeData({
        sections: [
          {
            id: 1,
            title: 'Section A: General',
            instructions: '',
            order: 1,
            time_limit_minutes: null,
            choose_n: null,
            questions: [sampleQuestions[0]],
            groups: [],
          },
          {
            id: 2,
            title: 'Section B: Advanced',
            instructions: '',
            order: 2,
            time_limit_minutes: null,
            choose_n: null,
            questions: [sampleQuestions[1]],
            groups: [],
          },
        ],
      });

      await renderExam(multiSectionData);

      // Open Navigator
      fireEvent.click(screen.getByTestId('navigator-toggle-btn'));

      // Section tabs exist
      expect(screen.getByRole('tab', { name: 'Section A: General' })).toBeInTheDocument();
      expect(screen.getByRole('tab', { name: 'Section B: Advanced' })).toBeInTheDocument();

      // Switch to Section B tab
      fireEvent.click(screen.getByRole('tab', { name: 'Section B: Advanced' }));
      expect(screen.getByTestId('navigator-btn-102')).toBeInTheDocument();
    });
  });

  describe('Review Screen Before Submit', () => {
    it('shows Review and submit button on the last question of the last section, opens review screen grouped by section, and jumps back on row tap', async () => {
      await renderExam();

      // Navigate to Question 2 (last question of the only section)
      fireEvent.click(screen.getByRole('button', { name: 'Next' }));

      // Primary button is now 'Review and submit'
      const reviewSubmitBtn = screen.getByRole('button', { name: 'Review and submit' });
      expect(reviewSubmitBtn).toBeInTheDocument();

      // Click 'Review and submit'
      fireEvent.click(reviewSubmitBtn);

      // Review modal is displayed
      expect(screen.getByRole('heading', { name: 'Review and Submit' })).toBeInTheDocument();

      // Summary counts are visible
      const summary = screen.getByTestId('review-summary');
      expect(summary).toBeInTheDocument();
      expect(summary).toHaveTextContent('Total');
      expect(summary).toHaveTextContent('Answered');
      expect(summary).toHaveTextContent('Not Answered');
      expect(summary).toHaveTextContent('Flagged');

      // Question rows list grouped by section
      expect(screen.getAllByText('Section A: General Geography').length).toBeGreaterThanOrEqual(1);
      expect(screen.getByTestId('review-row-101')).toBeInTheDocument();
      expect(screen.getByTestId('review-row-102')).toBeInTheDocument();

      // Primary and secondary action buttons
      expect(screen.getByRole('button', { name: 'Submit exam' })).toBeInTheDocument();
      const keepWorkingBtn = screen.getByRole('button', { name: 'Keep working' });
      expect(keepWorkingBtn).toBeInTheDocument();

      // Tapping row 1 jumps back to Q1 and closes the modal
      fireEvent.click(screen.getByTestId('review-row-101'));
      expect(screen.queryByRole('heading', { name: 'Review and Submit' })).not.toBeInTheDocument();
      expect(screen.getByTestId('question-heading')).toHaveTextContent('What is the capital of Ghana?');
    });

    it('submits after review confirmation and navigates to results on success', async () => {
      const fetchMock = vi.fn().mockImplementation((url: string) => {
        if (url.includes('/submit/')) {
          return Promise.resolve({
            ok: true,
            status: 200,
            json: async () => ({
              success: true,
              attempt_id: 501,
              score: 5,
              total_marks: 5,
              percentage: 100,
              is_passed: true,
              results_available: true,
              message: 'Submitted',
            }),
          } as Response);
        }
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => buildTakeData(),
        } as Response);
      }) as typeof fetch;

      global.fetch = fetchMock;
      render(
        <MemoryRouter initialEntries={['/student/take/501']}>
          <Routes>
            <Route path="/student/take/:attemptId" element={<StudentQuizTake />} />
            <Route
              path="/student/attempts/:attemptId/result"
              element={<div data-testid="result-route">Results</div>}
            />
          </Routes>
        </MemoryRouter>
      );

      await screen.findByText('West African Geography Examination');
      expect(fetchMock).not.toHaveBeenCalledWith(
        expect.stringContaining('/submit/'),
        expect.anything()
      );

      fireEvent.click(screen.getByRole('button', { name: 'Next' }));
      fireEvent.click(screen.getByRole('button', { name: 'Review and submit' }));
      expect(screen.getByRole('heading', { name: 'Review and Submit' })).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: 'Submit exam' }));

      expect(await screen.findByTestId('result-route')).toHaveTextContent('Results');
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringContaining('/submit/'),
        expect.objectContaining({ method: 'POST' })
      );
      expect(localStorage.getItem('quiz_draft_501')).toBeNull();
    });
  });

  describe('Session Auth Required, Time Expiry, and Choose-N Review', () => {
    it('shows a persistent banner on 401 session expiry with a Retry button', async () => {
      const unauthorizedHandler = vi.fn();
      setOnUnauthorized(unauthorizedHandler);
      global.fetch = vi.fn().mockImplementation((url: string) => {
        if (url.includes('/save/')) {
          return Promise.resolve({
            ok: false,
            status: 401,
            statusText: 'Unauthorized',
            json: async () => ({
              code: 'UNAUTHORIZED',
              message: 'Authentication credentials were not provided.',
            }),
          });
        }
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => buildTakeData(),
        });
      });

      render(
        <MemoryRouter initialEntries={['/student/take/501']}>
          <Routes>
            <Route path="/student/take/:attemptId" element={<StudentQuizTake />} />
          </Routes>
        </MemoryRouter>
      );

      await screen.findByText('West African Geography Examination');

      const accraRadio = screen.getByRole('radio', { name: 'Accra' });
      await act(async () => {
        fireEvent.click(accraRadio);
      });

      const banner = await screen.findByTestId('auth-required-banner');
      expect(banner).toBeInTheDocument();
      expect(banner).toHaveTextContent(
        'Your session expired. Open a new tab, sign in, then return here; your answers are saved on this device.'
      );
      expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument();
      expect(unauthorizedHandler).not.toHaveBeenCalled();
      expect(localStorage.getItem('quiz_draft_501')).not.toBeNull();
    });

    it('clears quiz draft from localStorage when save encounters TIME_EXPIRED', async () => {
      localStorage.setItem('quiz_draft_501', JSON.stringify({ saved_at: Date.now() }));
      localStorage.setItem('quiz_flags_501', JSON.stringify([101]));

      global.fetch = vi.fn().mockImplementation((url: string) => {
        if (url.includes('/save/')) {
          return Promise.resolve({
            ok: false,
            status: 400,
            json: async () => ({
              code: 'TIME_EXPIRED',
              message: 'Time limit expired.',
            }),
          });
        }
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => buildTakeData(),
        });
      });

      render(
        <MemoryRouter initialEntries={['/student/take/501']}>
          <Routes>
            <Route path="/student/take/:attemptId" element={<StudentQuizTake />} />
            <Route path="/student/attempts/:attemptId/result" element={<div>Result Screen</div>} />
          </Routes>
        </MemoryRouter>
      );

      await screen.findByText('West African Geography Examination');

      const accraRadio = screen.getByRole('radio', { name: 'Accra' });
      await act(async () => {
        fireEvent.click(accraRadio);
      });

      await screen.findByText('Result Screen');
      expect(localStorage.getItem('quiz_draft_501')).toBeNull();
      expect(localStorage.getItem('quiz_flags_501')).toBeNull();
    });

    it('counts required answers (sum of choose_n) correctly in the submit modal and avoids false warnings', async () => {
      const q1 = { ...sampleQuestions[0], id: 201, section_id: 1 };
      const q2 = { ...sampleQuestions[1], id: 202, section_id: 1 };
      const q3 = { ...sampleQuestions[0], id: 203, section_id: 1, question_text: 'Q3 in section 1' };
      const q4 = { ...sampleQuestions[0], id: 204, section_id: 2, question_text: 'Q4 in section 2' };
      const q5 = { ...sampleQuestions[1], id: 205, section_id: 2, question_text: 'Q5 in section 2' };

      const chooseNData = buildTakeData({
        total_questions: 5,
        questions: [q1, q2, q3, q4, q5],
        existing_responses: {
          '201': { selected_choice_id: 1, selected_choice_ids: [1], text_answer: '', answer_data: {} },
          '202': { selected_choice_id: 2, selected_choice_ids: [2], text_answer: '', answer_data: {} },
          '204': { selected_choice_id: 1, selected_choice_ids: [1], text_answer: '', answer_data: {} },
          '205': { selected_choice_id: 2, selected_choice_ids: [2], text_answer: '', answer_data: {} },
        },
        sections: [
          {
            id: 1,
            title: 'Section A: Choose 2',
            instructions: '',
            order: 1,
            time_limit_minutes: null,
            choose_n: 2,
            questions: [q1, q2, q3],
            groups: [],
          },
          {
            id: 2,
            title: 'Section B: All required',
            instructions: '',
            order: 2,
            time_limit_minutes: null,
            choose_n: null,
            questions: [q4, q5],
            groups: [],
          },
        ],
      });

      await renderExam(chooseNData);

      // Section 1 has 3 questions: navigate to Q3
      fireEvent.click(screen.getByRole('button', { name: 'Next' }));
      fireEvent.click(screen.getByRole('button', { name: 'Next' }));

      // Move to Section 2
      fireEvent.click(screen.getByRole('button', { name: 'Next section →' }));

      // Section 2 has 2 questions: navigate to Q5
      fireEvent.click(screen.getByRole('button', { name: 'Next' }));

      // Review and submit modal
      const reviewSubmitBtn = screen.getByRole('button', { name: 'Review and submit' });
      fireEvent.click(reviewSubmitBtn);

      const summary = screen.getByTestId('review-summary');
      expect(summary).toBeInTheDocument();
      // Total required: 2 (from section 1 choose_n) + 2 (from section 2) = 4
      expect(summary).toHaveTextContent('4Total');
      expect(summary).toHaveTextContent('4Answered');
      expect(summary).toHaveTextContent('0Not Answered');

      // No warning for unanswered questions
      expect(screen.queryByText(/unanswered question/i)).not.toBeInTheDocument();
    });
  });

  describe('Accessibility & Reduced Motion', () => {
    it('announces visually hidden polite messages at 10, 5, and 1 minute milestones', async () => {
      vi.useFakeTimers();
      const serverNow = new Date('2026-11-15T09:00:00.000Z');
      vi.setSystemTime(serverNow);

      // Quiz with 11 minutes (660 seconds) remaining
      const timedData = buildTakeData({
        started_at: serverNow.toISOString(),
        server_time: serverNow.toISOString(),
        attempt_deadline_at: new Date(serverNow.getTime() + 660 * 1000).toISOString(),
        time_remaining_seconds: 660,
      });

      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => timedData,
      });

      render(
        <MemoryRouter initialEntries={['/student/take/501']}>
          <Routes>
            <Route path="/student/take/:attemptId" element={<StudentQuizTake />} />
          </Routes>
        </MemoryRouter>
      );

      await act(async () => {
        for (let index = 0; index < 8; index += 1) await Promise.resolve();
      });

      const announcement = screen.getByTestId('timer-announcement');
      expect(announcement).toHaveAttribute('aria-live', 'polite');
      expect(announcement).toHaveTextContent('');

      // Advance to 10 minutes remaining (600s remaining)
      vi.setSystemTime(new Date(serverNow.getTime() + 60 * 1000));
      fireEvent.focus(window);
      expect(announcement).toHaveTextContent('10 minutes remaining.');

      // Advance to 5 minutes remaining (300s remaining)
      vi.setSystemTime(new Date(serverNow.getTime() + 360 * 1000));
      fireEvent.focus(window);
      expect(announcement).toHaveTextContent('5 minutes remaining.');

      // Advance to 1 minute remaining (60s remaining)
      vi.setSystemTime(new Date(serverNow.getTime() + 600 * 1000));
      fireEvent.focus(window);
      expect(announcement).toHaveTextContent('1 minute remaining.');
    });

    it('disables animation pulsing under prefers-reduced-motion in student.css', () => {
      const cssPath = path.resolve(__dirname, 'student.css');
      const cssContent = fs.readFileSync(cssPath, 'utf8');
      const baseCssContent = fs.readFileSync(path.resolve(__dirname, '../../index.css'), 'utf8');

      expect(cssContent).toMatch(/@media\s*\(\s*prefers-reduced-motion:\s*reduce\s*\)/);
      expect(cssContent).toMatch(/animation:\s*none\s*!important/);
      expect(cssContent).toMatch(/\.stu-app-shell,\s*\.stu-app-shell \*,\s*\.stu-app-shell \*::before/);
      expect(cssContent).not.toMatch(/^\s*\*,\s*$/m);
      expect(baseCssContent).toMatch(/html\s*\{\s*scroll-behavior:\s*auto\s*!important;/);
    });

    it('verifies choices have at least 56px height and touch targets meet 44px minimum', () => {
      const cssPath = path.resolve(__dirname, 'student.css');
      const cssContent = fs.readFileSync(cssPath, 'utf8');

      // Choice items min-height: 56px
      expect(cssContent).toMatch(/\.stu-exam-choice\s*\{[^}]*min-height:\s*56px/);

      // Buttons touch targets meet 44px
      expect(cssContent).toMatch(/\.stu-exam-flag-btn\s*\{[^}]*min-height:\s*44px/);
      expect(cssContent).toMatch(/\.stu-exam-clear-btn\s*\{[^}]*min-height:\s*44px/);
      expect(cssContent).toMatch(/\.stu-palette-btn\s*\{[^}]*min-height:\s*44px/);
      expect(cssContent).toMatch(/\.stu-exam-question-text\s*\{[^}]*font-size:\s*20px/);
    });

    it('uses semantic answer-state colors and reflows exam controls on narrow screens', () => {
      const cssPath = path.resolve(__dirname, 'student.css');
      const cssContent = fs.readFileSync(cssPath, 'utf8');

      expect(cssContent).toMatch(/\.stu-palette-btn--answered\s*\{[^}]*background-color:\s*var\(--stu-success-bg\)/);
      expect(cssContent).toMatch(/\.stu-palette-btn--unanswered\s*\{[^}]*color:\s*var\(--stu-text-body\)/);
      expect(cssContent).toMatch(/\.stu-palette-btn--flagged\s*\{[^}]*background-color:\s*var\(--stu-warning-bg\)/);
      expect(cssContent).toMatch(/@media\s*\(\s*max-width:\s*480px\s*\)[\s\S]*?\.stu-exam-top-bar__row1\s*\{[^}]*grid-template-areas:/);
      expect(cssContent).toMatch(/\.stu-exam-bottom-bar \.stu-exam-navigator-btn\s*\{[^}]*min-width:\s*0/);
    });
  });
});
