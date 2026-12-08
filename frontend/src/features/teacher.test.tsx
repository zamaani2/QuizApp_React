import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { BrowserRouter, MemoryRouter, Routes, Route } from 'react-router-dom';
import { TeacherDashboard } from './teacher/TeacherDashboard';
import { QuizList } from './teacher/QuizList';
import { QuizDetail } from './teacher/QuizDetail';
import { QuizQuestionsPage } from './teacher/QuizQuestionsPage';
import { QuizSettings } from './teacher/QuizSettings';
import { QuizResultsList } from './teacher/QuizResultsList';
import { GradingQueue } from './teacher/GradingQueue';
import { GradingAttempt } from './teacher/GradingAttempt';

describe('Phase 4 Teacher Feature Components', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  describe('TeacherDashboard Component', () => {
    it('renders dashboard metrics and recent activity', async () => {
      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          teacher_name: 'Prof. Minerva McGonagall',
          total_quizzes: 12,
          published_quizzes: 8,
          draft_quizzes: 3,
          archived_quizzes: 1,
          total_attempts: 140,
          completed_attempts_count: 135,
          quizzes_needing_grading_count: 4,
          avg_score: 82.5,
          recent_quizzes: [
            {
              id: 10,
              title: 'Transfiguration Exam',
              subject_name: 'Magic',
              status: 'published',
              total_questions: 15,
              total_marks: 75,
              created_at: '2026-11-01T10:00:00Z',
            },
          ],
          recent_attempts: [
            {
              id: 101,
              quiz_title: 'Transfiguration Exam',
              student_name: 'Hermione Granger',
              admission_number: 'STD-007',
              score: 74,
              total_marks: 75,
              percentage: 98.7,
              submitted_at: '2026-11-06T12:00:00Z',
              is_graded: true,
            },
          ],
        }),
      });

      render(
        <BrowserRouter>
          <TeacherDashboard />
        </BrowserRouter>
      );

      expect(
        await screen.findByRole('heading', {
          name: 'Prof. Minerva McGonagall — Home',
          level: 1,
        })
      ).toBeInTheDocument();
      expect(
        screen.getByRole('navigation', { name: 'Quick teaching shortcuts' })
      ).toBeInTheDocument();

      expect(screen.getByText('12')).toBeInTheDocument();
      expect(screen.getByText('135')).toBeInTheDocument();
      expect(screen.getByText('4')).toBeInTheDocument();
      expect(screen.getByText('82.5%')).toBeInTheDocument();
      expect(screen.getByText('Transfiguration Exam')).toBeInTheDocument();
      expect(screen.getByText('Hermione Granger')).toBeInTheDocument();
    });

    it('renders loading skeletons while fetching dashboard data', () => {
      global.fetch = vi.fn().mockImplementation(() => new Promise(() => {})); // Never resolves

      render(
        <BrowserRouter>
          <TeacherDashboard />
        </BrowserRouter>
      );

      const loadingContainer = document.querySelector('[aria-busy="true"]');
      expect(loadingContainer).toBeInTheDocument();
      expect(loadingContainer).toHaveClass('teacher-dashboard__loading');
      expect(screen.getByRole('status')).toHaveTextContent('Loading teacher dashboard');
    });

    it('renders empty states when there are no recent quizzes and attempts', async () => {
      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          teacher_name: 'Prof. Flitwick',
          total_quizzes: 0,
          published_quizzes: 0,
          draft_quizzes: 0,
          archived_quizzes: 0,
          total_attempts: 0,
          completed_attempts_count: 0,
          quizzes_needing_grading_count: 0,
          avg_score: 0,
          recent_quizzes: [],
          recent_attempts: [],
        }),
      });

      render(
        <BrowserRouter>
          <TeacherDashboard />
        </BrowserRouter>
      );

      await waitFor(() => {
        expect(screen.getByText('Prof. Flitwick — Home')).toBeInTheDocument();
      });

      expect(screen.getByText('No quizzes created yet.')).toBeInTheDocument();
      expect(screen.getByText('No student attempts recorded yet.')).toBeInTheDocument();
      expect(screen.getByRole('link', { name: '+ Create Quiz' })).toBeInTheDocument();
    });

    it('renders error alert when dashboard fetch fails and allows dismissal', async () => {
      global.fetch = vi.fn().mockRejectedValue(new Error('Network error loading dashboard'));

      render(
        <BrowserRouter>
          <TeacherDashboard />
        </BrowserRouter>
      );

      await waitFor(() => {
        expect(screen.getByText('Network error loading dashboard')).toBeInTheDocument();
      });
      expect(
        screen.getByRole('heading', { name: 'Teacher dashboard unavailable' })
      ).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument();
      expect(screen.queryByText('My Quizzes')).not.toBeInTheDocument();

      const dismissBtn = screen.getByRole('button', { name: /close|dismiss/i });
      fireEvent.click(dismissBtn);

      await waitFor(() => {
        expect(screen.queryByText('Network error loading dashboard')).not.toBeInTheDocument();
      });
    });
  });

  describe('QuizList Component', () => {
    it('renders quiz catalog with filter tabs', async () => {
      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          count: 1,
          results: [
            {
              id: 1,
              title: 'Potions Midterm',
              subject_name: 'Chemistry',
              academic_year: '2026/2027',
              term: 'Term 1',
              status: 'published',
              duration_minutes: 60,
              total_questions: 20,
              total_marks: 100,
              total_attempts: 28,
              avg_score: 79.4,
              created_at: '2026-10-15T09:00:00Z',
            },
          ],
        }),
      });

      render(
        <BrowserRouter>
          <QuizList />
        </BrowserRouter>
      );

      await waitFor(() => {
        expect(screen.getAllByText('Potions Midterm').length).toBeGreaterThanOrEqual(1);
      });

      expect(screen.getByText(/Quiz Catalog/)).toBeInTheDocument();
      expect(screen.getByText(/Chemistry\s*·\s*2026\/2027/)).toBeInTheDocument();
      expect(screen.getAllByRole('button', { name: /^(All|Draft|Published|Archived)$/ })).toHaveLength(4);
      expect(screen.getByText('100 marks')).toBeInTheDocument();
      expect(screen.getAllByText('20').length).toBeGreaterThanOrEqual(1);
      expect(screen.getAllByText('PUBLISHED').length).toBeGreaterThanOrEqual(1);
      expect(screen.getByRole('table', { name: 'Quiz catalog' })).toBeInTheDocument();
      const quizRow = screen.getAllByRole('row')[1];
      expect(within(quizRow).getByRole('link', { name: 'Open' })).toHaveAttribute(
        'href',
        '/teacher/quizzes/1'
      );
      expect(within(quizRow).getByRole('link', { name: 'Settings' })).toHaveAttribute(
        'href',
        '/teacher/quizzes/1/settings'
      );
      expect(within(quizRow).getByRole('button', { name: 'Archive Potions Midterm' })).toBeInTheDocument();
      const deleteButton = within(quizRow).getByRole('button', { name: 'Delete Potions Midterm' });
      expect(deleteButton).toBeDisabled();
      expect(deleteButton.parentElement).toHaveAttribute(
        'title',
        'This quiz has recorded attempts and cannot be deleted. Archive it instead.'
      );
    });

    it('filters by search and status and shows an empty state', async () => {
      const fetchMock = vi.fn().mockImplementation((url: string) => ({
        ok: true,
        status: 200,
        json: async () => ({
          count: 1,
          results: String(url).includes('status=draft')
            ? []
            : [{
                id: 1,
                title: 'Potions Midterm',
                subject_name: 'Chemistry',
                academic_year: '2026/2027',
                term: 'Term 1',
                status: 'published',
                duration_minutes: 60,
                total_questions: 20,
                total_marks: 100,
                total_attempts: 28,
                avg_score: 79.4,
                created_at: '2026-10-15T09:00:00Z',
              }],
        }),
      }));
      global.fetch = fetchMock as typeof fetch;

      render(
        <BrowserRouter>
          <QuizList />
        </BrowserRouter>
      );

      expect(await screen.findAllByText('Potions Midterm')).not.toHaveLength(0);
      fireEvent.change(screen.getByRole('textbox', { name: 'Search quizzes' }), {
        target: { value: 'No match' },
      });
      expect(screen.getByText('No quizzes matched "No match".')).toBeInTheDocument();

      fireEvent.change(screen.getByRole('textbox', { name: 'Search quizzes' }), {
        target: { value: '' },
      });
      fireEvent.click(screen.getByRole('button', { name: 'Draft' }));
      expect(await screen.findByText('There are no draft quizzes yet.')).toBeInTheDocument();
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/v1/teacher/quizzes/?status=draft',
        expect.anything()
      );
    });
  });

  describe('QuizDetail Component', () => {
    it('supports keyboard navigation and dismissal for the options menu', async () => {
      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          id: 9,
          title: 'Keyboard quiz',
          description: '',
          subject_name: 'Spellcraft',
          status: 'draft',
          duration_minutes: 0,
          pass_percentage: 50,
          max_attempts: 1,
          total_questions: 1,
          total_marks: 1,
          total_attempts: 0,
          assigned_classes: [],
          questions: [{
            id: 19,
            question_text: 'Question',
            question_type: 'essay',
            marks: 1,
            order: 1,
            choices: [],
          }],
        }),
      });

      render(
        <MemoryRouter initialEntries={['/teacher/quizzes/9']}>
          <Routes>
            <Route path="/teacher/quizzes/:id" element={<QuizDetail />} />
          </Routes>
        </MemoryRouter>
      );

      const trigger = await screen.findByRole('button', { name: 'Quiz options menu' });
      expect(trigger).toHaveAttribute('aria-haspopup', 'menu');
      fireEvent.click(trigger);
      expect(trigger).toHaveAttribute('aria-expanded', 'true');
      const settings = screen.getByRole('menuitem', { name: 'Settings' });
      expect(settings).toHaveFocus();
      fireEvent.keyDown(settings, { key: 'ArrowDown' });
      expect(screen.getByRole('menuitem', { name: 'Archive' })).toHaveFocus();
      fireEvent.keyDown(screen.getByRole('menuitem', { name: 'Archive' }), { key: 'Escape' });
      expect(screen.queryByRole('menu')).not.toBeInTheDocument();
      expect(trigger).toHaveAttribute('aria-expanded', 'false');
      expect(trigger).toHaveFocus();

      fireEvent.click(trigger);
      fireEvent.mouseDown(document.body);
      expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    });

    it('renders the quiz overview without the question list', async () => {
      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          id: 1,
          title: 'Charms Practical',
          description: 'Levitation and illumination spells assessment',
          subject_name: 'Spellcraft',
          academic_year: '2026/2027',
          term: 'Term 1',
          status: 'published',
          duration_minutes: 45,
          pass_percentage: 60,
          max_attempts: 1,
          total_questions: 1,
          total_marks: 10,
          total_attempts: 22,
          assigned_classes: [{ id: 3, name: 'Gryffindor Year 1' }],
          questions: [
            {
              id: 101,
              question_text: 'What incantation is used to levitate objects?',
              question_type: 'multiple_choice',
              marks: 10,
              order: 1,
              choices: [
                { id: 1, choice_text: 'Wingardium Leviosa', is_correct: true },
                { id: 2, choice_text: 'Alohomora', is_correct: false },
              ],
            },
          ],
        }),
      });

      render(
        <MemoryRouter initialEntries={['/teacher/quizzes/1']}>
          <Routes>
            <Route path="/teacher/quizzes/:id" element={<QuizDetail />} />
          </Routes>
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.getByText('Charms Practical')).toBeInTheDocument();
      });

      expect(screen.getByText('Spellcraft')).toBeInTheDocument();
      expect(screen.getByText('Setup Checklist')).toBeInTheDocument();
      expect(screen.getByText('Progress: 3 of 3 completed')).toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'Settings' })).toHaveAttribute(
        'href',
        '/teacher/quizzes/1/settings'
      );
      expect(screen.getByText('Submissions & Results')).toBeInTheDocument();
      expect(screen.queryByText('What incantation is used to levitate objects?')).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Unpublish' })).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Publish' })).not.toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: 'Quiz options menu' }));
      const deleteAction = screen.getByRole('menuitem', { name: 'Delete' });
      expect(deleteAction).toBeDisabled();
      expect(screen.getByText(/recorded attempts and cannot be deleted\. Archive it instead/i)).toBeInTheDocument();
      expect(screen.getByRole('menuitem', { name: 'Archive' })).toBeInTheDocument();
    });

    it('shows one disabled publish action and the reason while a draft is incomplete', async () => {
      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          id: 2,
          title: 'Draft Quiz',
          description: '',
          subject_name: 'Spellcraft',
          academic_year: '2026/2027',
          term: 'Term 1',
          status: 'draft',
          duration_minutes: 0,
          pass_percentage: 50,
          passing_marks: 0,
          max_attempts: 3,
          total_questions: 0,
          total_marks: 0,
          total_attempts: 0,
          assigned_classes: [],
          questions: [],
        }),
      });

      render(
        <MemoryRouter initialEntries={['/teacher/quizzes/2']}>
          <Routes>
            <Route path="/teacher/quizzes/:id" element={<QuizDetail />} />
          </Routes>
        </MemoryRouter>
      );

      const publishButton = await screen.findByRole('button', { name: 'Publish' });
      expect(publishButton).toBeDisabled();
      expect(screen.getAllByText(/Add at least one question before publishing/).length).toBeGreaterThanOrEqual(1);
      expect(screen.getByText('Progress: 0 of 3 completed')).toBeInTheDocument();
      expect(screen.getByText('Review settings')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Unpublish' })).not.toBeInTheDocument();
    });

    it('shows section-specific publish blockers in the checklist', async () => {
      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          id: 8,
          title: 'Sectioned quiz',
          description: '',
          subject_name: 'Spellcraft',
          status: 'draft',
          duration_minutes: 0,
          pass_percentage: 50,
          max_attempts: 1,
          total_questions: 1,
          total_marks: 2,
          total_attempts: 0,
          assigned_classes: [{ id: 3, name: 'Gryffindor Year 1' }],
          sections: [{
            id: 1,
            title: 'Part A',
            instructions: '',
            order: 1,
            time_limit_minutes: null,
            choose_n: null,
            question_ids: [],
            groups: [],
          }],
          questions: [{
            id: 17,
            question_text: 'Unassigned',
            question_type: 'essay',
            marks: 2,
            order: 1,
            section_id: null,
            choices: [],
          }],
        }),
      });

      render(
        <MemoryRouter initialEntries={['/teacher/quizzes/8']}>
          <Routes>
            <Route path="/teacher/quizzes/:id" element={<QuizDetail />} />
          </Routes>
        </MemoryRouter>
      );

      expect(await screen.findByRole('button', { name: 'Publish' })).toBeDisabled();
      expect(screen.getAllByText(/Section "Part A" has no questions/).length).toBeGreaterThan(0);
      expect(screen.getAllByText(/1 question\(s\) need to be assigned to a section/).length).toBeGreaterThan(0);
    });
  });

  describe('QuizQuestionsPage Component', () => {
    const quizListResponse = {
      count: 1,
      results: [{
        id: 1,
        title: 'Potions Midterm',
        subject_name: 'Chemistry',
        academic_year: '2026/2027',
        term: 'Term 1',
        status: 'draft',
        duration_minutes: 0,
        total_questions: 2,
        total_marks: 4,
        total_attempts: 0,
        avg_score: 0,
        created_at: null,
      }],
    };
    const quizDetailResponse = {
      id: 1,
      title: 'Potions Midterm',
      subject_name: 'Chemistry',
      academic_year: '2026/2027',
      term: 'Term 1',
      status: 'draft',
      duration_minutes: 0,
      pass_percentage: 50,
      max_attempts: 3,
      total_questions: 2,
      total_marks: 4,
      total_attempts: 0,
      assigned_classes: [],
      unsectioned_groups: [],
      questions: [
        { id: 11, question_text: 'First question', question_type: 'essay', marks: 2, order: 1, choices: [] },
        { id: 12, question_text: 'Second question', question_type: 'essay', marks: 2, order: 2, choices: [] },
      ],
    };

    it('honors a quiz deep link and shows the question empty state', async () => {
      global.fetch = vi.fn().mockImplementation((url: string) => {
        const detail = String(url).includes('/teacher/quizzes/1/');
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => detail
            ? {
                id: 1,
                title: 'Potions Midterm',
                subject_name: 'Chemistry',
                academic_year: '2026/2027',
                term: 'Term 1',
                status: 'draft',
                duration_minutes: 0,
                pass_percentage: 50,
                max_attempts: 3,
                total_questions: 0,
                total_marks: 0,
                total_attempts: 0,
                assigned_classes: [],
                questions: [],
              }
            : {
                count: 1,
                results: [{
                  id: 1,
                  title: 'Potions Midterm',
                  subject_name: 'Chemistry',
                  academic_year: '2026/2027',
                  term: 'Term 1',
                  status: 'draft',
                  duration_minutes: 0,
                  total_questions: 0,
                  total_marks: 0,
                  total_attempts: 0,
                  avg_score: 0,
                  created_at: null,
                }],
              },
        });
      });

      render(
        <MemoryRouter initialEntries={['/teacher/questions/1']}>
          <Routes>
            <Route path="/teacher/questions/:quizId" element={<QuizQuestionsPage />} />
          </Routes>
        </MemoryRouter>
      );

      expect((await screen.findAllByText('Write a question')).length).toBeGreaterThanOrEqual(1);
      expect(screen.getByLabelText('Select Quiz:')).toHaveValue('1');
      expect(screen.getAllByText('Import from file').length).toBeGreaterThanOrEqual(1);
      expect(screen.getByRole('link', { name: '+ Add question' })).toHaveAttribute(
        'href',
        '/teacher/questions/1/new'
      );
    });

    it('separates section management from quiz-wide passage creation and assignment', async () => {
      let sections: Array<{
        id: number;
        title: string;
        instructions: string;
        order: number;
        time_limit_minutes: number | null;
        choose_n: number | null;
        question_ids: number[];
        groups: Array<{ id: number; title: string; stimulus_text: string; order: number }>;
      }> = [];
      const unsectionedGroups: Array<{
        id: number;
        section_id: null;
        title: string;
        stimulus_text: string;
        order: number;
      }> = [];
      let questions = quizDetailResponse.questions;
      const fetchMock = vi.fn().mockImplementation((input: RequestInfo | URL, init?: RequestInit) => {
        const path = String(input);
        const requestBody = init?.body ? JSON.parse(String(init.body)) : {};
        const response = (body: unknown) => Promise.resolve({
          ok: true,
          status: 200,
          json: async () => body,
        });

        if (path.endsWith('/sections/') && init?.method === 'POST') {
          const section = {
            id: sections.length ? 22 : 21,
            title: requestBody.title,
            instructions: requestBody.instructions,
            order: sections.length + 1,
            time_limit_minutes: requestBody.time_limit_minutes,
            choose_n: null,
            question_ids: [],
            groups: [],
          };
          sections.push(section);
          return response({ success: true, section });
        }
        if (path.endsWith('/sections/21/') && init?.method === 'PATCH') {
          sections[0] = { ...sections[0], ...requestBody };
          return response({ success: true, section: sections[0] });
        }
        if (path.endsWith('/sections/reorder/') && init?.method === 'POST') {
          sections = requestBody.section_ids.map((id: number) => {
            const section = sections.find((item) => item.id === id);
            return { ...section, order: requestBody.section_ids.indexOf(id) + 1 };
          });
          return response({ success: true });
        }
        if (path.endsWith('/groups/') && init?.method === 'POST') {
          const sectionId = requestBody.section_id == null ? null : Number(requestBody.section_id);
          const group = {
            id: sectionId === null ? 32 : 31,
            section_id: sectionId,
            title: requestBody.title,
            stimulus_text: requestBody.stimulus_text,
            order: 1,
          };
          if (sectionId === null) unsectionedGroups.push({ ...group, section_id: null });
          else sections[0].groups.push(group);
          return response({ success: true, group });
        }
        if (path.endsWith('/questions/assign/')) {
          sections[0].question_ids = requestBody.question_ids;
          questions = questions.map((question) => requestBody.question_ids.includes(question.id)
            ? { ...question, section_id: requestBody.section_id, group_id: requestBody.group_id }
            : question);
          return response({ success: true, assigned_count: requestBody.question_ids.length });
        }
        if (path.endsWith('/teacher/quizzes/1/')) {
          return response({ ...quizDetailResponse, questions, sections, unsectioned_groups: unsectionedGroups });
        }
        if (path.includes('/teacher/quizzes')) return response(quizListResponse);
        throw new Error(`Unexpected request: ${path}`);
      });
      global.fetch = fetchMock as typeof fetch;
      vi.stubGlobal('localStorage', {
        getItem: vi.fn().mockReturnValue(null),
        setItem: vi.fn(),
        removeItem: vi.fn(),
      });

      render(
        <MemoryRouter initialEntries={['/teacher/questions/1']}>
          <Routes>
            <Route path="/teacher/questions/:quizId" element={<QuizQuestionsPage />} />
          </Routes>
        </MemoryRouter>
      );

      const sectionBadge = await screen.findByRole('button', {
        name: 'Change section for question 1 (currently Unassigned)',
      });
      expect(screen.getAllByText('No passage')).toHaveLength(2);
      fireEvent.click(sectionBadge);
      const drawer = await screen.findByRole('dialog', { name: 'Sections' });
      fireEvent.click(within(drawer).getByText('Add a section'));
      fireEvent.change(screen.getByLabelText('Section title'), { target: { value: 'Reading' } });
      fireEvent.change(screen.getByLabelText('Instructions (optional)'), { target: { value: 'Read carefully.' } });
      fireEvent.click(within(drawer).getByRole('button', { name: 'Add section' }));
      await waitFor(() => {
        expect(fetchMock.mock.calls.some(([url, request]) =>
          String(url).endsWith('/sections/') && request?.method === 'POST'
        )).toBe(true);
      });
      expect(await within(drawer).findByText('Section added.')).toBeInTheDocument();
      expect(await within(drawer).findByText('Reading', { selector: 'strong' })).toBeInTheDocument();

      fireEvent.change(within(drawer).getByLabelText('Destination section'), { target: { value: '21' } });
      fireEvent.click(within(drawer).getByText('Reading', { selector: 'strong' }));
      fireEvent.click(within(drawer).getByText('Shared passages (0)'));
      const sectionPassage = within(drawer).getByText('Add a shared passage').closest('details');
      if (!sectionPassage) throw new Error('Section passage form was not found.');
      fireEvent.click(within(sectionPassage).getByText('Add a shared passage'));
      fireEvent.change(within(sectionPassage).getByLabelText('Passage title'), { target: { value: 'Shared passage' } });
      const passageText = within(sectionPassage).getByLabelText('Passage text') as HTMLTextAreaElement;
      fireEvent.change(passageText, { target: { value: 'A short passage.' } });
      fireEvent.click(within(sectionPassage).getByRole('button', { name: 'Insert table' }));
      expect(passageText.value).toContain('| Product | Quantity | Unit Price |');
      fireEvent.click(within(sectionPassage).getByRole('button', { name: 'Add passage' }));
      await waitFor(() => {
        const groupCreate = fetchMock.mock.calls.find(([url, request]) =>
          String(url).endsWith('/groups/') && request?.method === 'POST'
        );
        expect(groupCreate).toBeDefined();
        expect(JSON.parse(String(groupCreate?.[1]?.body)).stimulus_text).toContain(
          '| Product | Quantity | Unit Price |'
        );
      });
      await within(drawer).findByText('Shared passage', { selector: 'summary' });
      fireEvent.change(within(drawer).getByLabelText('Shared passage (optional)'), { target: { value: '31' } });
      fireEvent.click(within(drawer).getByRole('button', { name: 'Assign selected questions' }));

      await waitFor(() => {
        const assignment = fetchMock.mock.calls.find(([url]) => String(url).endsWith('/questions/assign/'));
        expect(assignment).toBeDefined();
        expect(JSON.parse(String(assignment?.[1]?.body))).toMatchObject({
          question_ids: [11],
          section_id: 21,
          group_id: 31,
        });
      });
      expect(await screen.findByText('Passage: Shared passage')).toBeInTheDocument();
      expect(await screen.findByRole('button', { name: 'Change section for question 1 (currently Reading)' })).toBeInTheDocument();

      fireEvent.click(within(drawer).getByText('Reading', { selector: 'strong' }));
      const updatedSection = within(drawer);
      fireEvent.change(updatedSection.getByLabelText('Time limit (minutes)'), { target: { value: '5' } });
      fireEvent.change(updatedSection.getByLabelText('Choose N'), { target: { value: '1' } });
      fireEvent.click(updatedSection.getByRole('button', { name: 'Save section' }));
      await waitFor(() => {
        const update = fetchMock.mock.calls.find(([url, request]) =>
          String(url).endsWith('/sections/21/') && request?.method === 'PATCH'
        );
        expect(JSON.parse(String(update?.[1]?.body))).toMatchObject({
          time_limit_minutes: 5,
          choose_n: 1,
        });
      });

      const addDetails = within(drawer).getByText('Add a section').closest('details') as HTMLDetailsElement;
      if (!addDetails.open) fireEvent.click(within(drawer).getByText('Add a section'));
      const addSectionButton = within(drawer).getByRole('button', { name: 'Add section' });
      await waitFor(() => expect(addSectionButton).toBeEnabled());
      fireEvent.change(screen.getByLabelText('Section title'), { target: { value: 'Review' } });
      fireEvent.click(addSectionButton);
      await waitFor(() => {
        expect(fetchMock.mock.calls.filter(([url, request]) =>
          String(url).endsWith('/sections/') && request?.method === 'POST'
        )).toHaveLength(2);
      });
      expect(await within(drawer).findByText('Review', { selector: 'strong' })).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Move Review up' }));
      await waitFor(() => {
        const reorder = fetchMock.mock.calls.find(([url]) => String(url).endsWith('/sections/reorder/'));
        expect(JSON.parse(String(reorder?.[1]?.body))).toEqual({ section_ids: [22, 21] });
      });

      fireEvent.click(within(drawer).getByRole('button', { name: 'Close sections' }));
      fireEvent.click(await screen.findByRole('button', { name: 'Quiz-wide passages' }));
      const unsectionedDrawer = await screen.findByRole('dialog', { name: 'Quiz-wide passages' });
      const quizWidePassage = within(unsectionedDrawer).getByText('Add a quiz-wide passage').closest('details');
      if (!quizWidePassage) throw new Error('Quiz-wide passage form was not found.');
      fireEvent.click(within(quizWidePassage).getByText('Add a quiz-wide passage'));
      fireEvent.change(within(quizWidePassage).getByLabelText('Passage title'), {
        target: { value: 'Shared spreadsheet' },
      });
      const unsectionedPassage = within(quizWidePassage).getByLabelText('Passage text') as HTMLTextAreaElement;
      fireEvent.change(unsectionedPassage, { target: { value: 'Reference data.' } });
      fireEvent.click(within(quizWidePassage).getByRole('button', { name: 'Add quiz-wide passage' }));
      await within(unsectionedDrawer).findByText('Shared spreadsheet', { selector: 'summary' });
      fireEvent.change(within(unsectionedDrawer).getByLabelText('Quiz-wide passage'), {
        target: { value: '32' },
      });
      fireEvent.click(within(unsectionedDrawer).getByLabelText('Question 2: Second question'));
      fireEvent.click(within(unsectionedDrawer).getByRole('button', { name: 'Assign selected questions' }));
      await waitFor(() => {
        const assignment = fetchMock.mock.calls.filter(([url]) => String(url).endsWith('/questions/assign/')).pop();
        expect(JSON.parse(String(assignment?.[1]?.body))).toMatchObject({
          question_ids: [12],
          section_id: null,
          group_id: 32,
        });
      });
      expect(await screen.findByText('Passage: Shared spreadsheet')).toBeInTheDocument();
      vi.unstubAllGlobals();
    });

    it('rolls back a keyboard reorder when the API rejects it', async () => {
      const fetchMock = vi.fn().mockImplementation((url: string) => {
        if (String(url).includes('/questions/reorder/')) {
          return Promise.resolve({
            ok: false,
            status: 409,
            statusText: 'Conflict',
            json: async () => ({ code: 'QUIZ_CONFLICT', message: 'Order rejected.' }),
          });
        }
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => String(url).endsWith('/1/') ? quizDetailResponse : quizListResponse,
        });
      });
      global.fetch = fetchMock as typeof fetch;

      const { container } = render(
        <MemoryRouter initialEntries={['/teacher/questions/1']}>
          <Routes>
            <Route path="/teacher/questions/:quizId" element={<QuizQuestionsPage />} />
          </Routes>
        </MemoryRouter>
      );

      await screen.findByText('First question');
      fireEvent.click(screen.getByRole('button', { name: 'Move question 2 up' }));
      expect(await screen.findByText('Order rejected.')).toBeInTheDocument();

      const questionRows = Array.from(container.querySelectorAll('article'));
      expect(questionRows[0]).toHaveTextContent('First question');
      expect(questionRows[1]).toHaveTextContent('Second question');
    });

    it('surfaces a 409 bulk-delete refusal', async () => {
      const fetchMock = vi.fn().mockImplementation((url: string) => {
        if (String(url).includes('/questions/bulk-delete/')) {
          return Promise.resolve({
            ok: false,
            status: 409,
            statusText: 'Conflict',
            json: async () => ({ code: 'QUIZ_DELETE_CONFLICT', message: 'Questions cannot be deleted after attempts.' }),
          });
        }
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => String(url).endsWith('/1/')
            ? { ...quizDetailResponse, questions: [quizDetailResponse.questions[0]], total_questions: 1 }
            : quizListResponse,
        });
      });
      global.fetch = fetchMock as typeof fetch;

      render(
        <MemoryRouter initialEntries={['/teacher/questions/1']}>
          <Routes>
            <Route path="/teacher/questions/:quizId" element={<QuizQuestionsPage />} />
          </Routes>
        </MemoryRouter>
      );

      await screen.findByText('First question');
      fireEvent.click(screen.getByRole('checkbox', { name: 'Select question 1' }));
      fireEvent.click(screen.getByRole('button', { name: 'Delete selected (1)' }));
      fireEvent.click(await screen.findByRole('button', { name: 'Delete 1 Questions' }));
      expect(await screen.findByText('Questions cannot be deleted after attempts.')).toBeInTheDocument();
    });

    it('prompts quiz creation when no quizzes are available', async () => {
      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({ count: 0, results: [] }),
      });

      render(
        <MemoryRouter initialEntries={['/teacher/questions']}>
          <Routes>
            <Route path="/teacher/questions" element={<QuizQuestionsPage />} />
          </Routes>
        </MemoryRouter>
      );

      expect(await screen.findByText('No Quizzes Available')).toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'Create a quiz' })).toHaveAttribute(
        'href',
        '/teacher/quizzes/new'
      );
    });
  });

  describe('QuizSettings Component', () => {
    it('saves and reloads the hidden-results option', async () => {
      let savedQuiz: Record<string, unknown> = {
        id: 3,
        title: 'Settings Quiz',
        description: '',
        subject_name: 'Chemistry',
        subject_id: 1,
        academic_year: '2026/2027',
        academic_year_id: 5,
        term: 'Term 1',
        term_id: 6,
        status: 'published',
        duration_minutes: 30,
        passing_marks: 10,
        pass_percentage: 50,
        max_attempts: 1,
        total_questions: 2,
        total_marks: 20,
        total_attempts: 3,
        assigned_classes: [],
        questions: [],
        show_results_immediately: true,
        show_correct_answers: true,
        allow_review: true,
      };
      const fetchMock = vi.fn().mockImplementation((url: string, options?: RequestInit) => {
        if (String(url).includes('/quiz-options/')) {
          return Promise.resolve({
            ok: true,
            status: 200,
            json: async () => ({
              subjects: [{ id: 1, name: 'Chemistry' }],
              classes: [],
              academic_years: [{ id: 5, name: '2026/2027' }],
              terms: [{ id: 6, academic_year_id: 5, name: 'Term 1' }],
              categories: [],
              teachers: [],
              is_admin: false,
            }),
          });
        }
        if (options?.method === 'PATCH') {
          savedQuiz = { ...savedQuiz, ...JSON.parse(String(options.body)) };
          return Promise.resolve({
            ok: true,
            status: 200,
            json: async () => ({ success: true, quiz_id: 3, message: 'Saved' }),
          });
        }
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => savedQuiz,
        });
      });
      global.fetch = fetchMock as typeof fetch;

      render(
        <MemoryRouter initialEntries={['/teacher/quizzes/3/settings']}>
          <Routes>
            <Route path="/teacher/quizzes/:id/settings" element={<QuizSettings />} />
          </Routes>
        </MemoryRouter>
      );

      const hiddenResults = await screen.findByRole('radio', { name: /Hide until I release them/ });
      expect(screen.getByTestId('live-quiz-edit-warning')).toHaveTextContent(
        '3 students have attempted this quiz. Changes affect new attempts only.'
      );
      fireEvent.click(hiddenResults);

      const expectedPayloads = [
        { name: 'Score only', show_correct_answers: false, allow_review: false },
        { name: 'Score and answers', show_correct_answers: false, allow_review: true },
        { name: 'Score, answers and correct answers', show_correct_answers: true, allow_review: true },
      ];
      for (const expected of expectedPayloads) {
        fireEvent.click(within(screen.getByRole('group', { name: 'Results shown after release' }))
          .getByRole('radio', { name: expected.name }));
        fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }));

        await screen.findByText('Quiz settings saved successfully.');
        const patchCall = fetchMock.mock.calls
          .filter(([, options]) => options?.method === 'PATCH')
          .slice(-1)[0];
        const payload = JSON.parse(String(patchCall?.[1]?.body)) as Record<string, unknown>;
        expect(payload).toMatchObject({
          show_results_immediately: false,
          show_correct_answers: expected.show_correct_answers,
          allow_review: expected.allow_review,
        });
      }

      expect(screen.getByRole('radio', { name: /Hide until I release them/ })).toBeChecked();
    });

    it('handles quiz password setting, password set badge, and change password flow', async () => {
      let savedQuiz: Record<string, unknown> = {
        id: 4,
        title: 'Password Quiz',
        description: '',
        subject_name: 'Chemistry',
        subject_id: 1,
        academic_year: '2026/2027',
        academic_year_id: 5,
        term: 'Term 1',
        term_id: 6,
        status: 'published',
        duration_minutes: 30,
        passing_marks: 10,
        pass_percentage: 50,
        max_attempts: 1,
        total_questions: 2,
        total_marks: 20,
        total_attempts: 0,
        assigned_classes: [],
        questions: [],
        require_password: true,
        password_set: true,
      };
      const fetchMock = vi.fn().mockImplementation((url: string, options?: RequestInit) => {
        if (String(url).includes('/quiz-options/')) {
          return Promise.resolve({
            ok: true,
            status: 200,
            json: async () => ({
              subjects: [{ id: 1, name: 'Chemistry' }],
              classes: [],
              academic_years: [{ id: 5, name: '2026/2027' }],
              terms: [{ id: 6, academic_year_id: 5, name: 'Term 1' }],
              categories: [],
              teachers: [],
              is_admin: false,
            }),
          });
        }
        if (options?.method === 'PATCH') {
          savedQuiz = { ...savedQuiz, ...JSON.parse(String(options.body)) };
          return Promise.resolve({
            ok: true,
            status: 200,
            json: async () => ({ success: true, quiz_id: 4, message: 'Saved' }),
          });
        }
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => savedQuiz,
        });
      });
      global.fetch = fetchMock as typeof fetch;

      render(
        <MemoryRouter initialEntries={['/teacher/quizzes/4/settings']}>
          <Routes>
            <Route path="/teacher/quizzes/:id/settings" element={<QuizSettings />} />
          </Routes>
        </MemoryRouter>
      );

      const badge = await screen.findByTestId('password-set-badge');
      expect(badge).toHaveTextContent('Password set');
      expect(screen.queryByPlaceholderText('Enter quiz password...')).not.toBeInTheDocument();

      const changeBtn = screen.getByTestId('change-password-button');
      fireEvent.click(changeBtn);

      const passwordInput = screen.getByPlaceholderText('Enter new quiz password...');
      expect(passwordInput).toBeInTheDocument();

      fireEvent.change(passwordInput, { target: { value: 'NewSecretPass123' } });

      fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }));
      await screen.findByText('Quiz settings saved successfully.');

      const patchCall = fetchMock.mock.calls
        .filter(([, options]) => options?.method === 'PATCH')
        .slice(-1)[0];
      const payload = JSON.parse(String(patchCall?.[1]?.body)) as Record<string, unknown>;
      expect(payload.require_password).toBe(true);
      expect(payload.quiz_password).toBe('NewSecretPass123');
    });
  });

  describe('QuizResultsList Component', () => {
    it('renders attempts list with student scores and pass rate metrics', async () => {
      const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null);
      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          count: 2,
          results: [
            {
              id: 1,
              quiz_id: 5,
              quiz_title: 'Arithmancy Quiz',
              student_name: 'Ron Weasley',
              admission_number: 'STD-008',
              class_name: 'Class 3A',
              score: 80,
              total_marks: 100,
              percentage: 80,
              attempt_number: 1,
              is_passed: true,
              needs_grading: false,
              is_graded: true,
              has_pending_essay: false,
              started_at: '2026-11-05T09:00:00Z',
              submitted_at: '2026-11-05T09:40:00Z',
            },
            {
              id: 2,
              quiz_id: 5,
              quiz_title: 'Arithmancy Quiz',
              student_name: 'Draco Malfoy',
              admission_number: 'STD-009',
              class_name: 'Class 3A',
              score: 45,
              total_marks: 100,
              percentage: 45,
              attempt_number: 1,
              is_passed: false,
              needs_grading: false,
              is_graded: true,
              has_pending_essay: false,
              started_at: '2026-11-05T09:00:00Z',
              submitted_at: '2026-11-05T09:50:00Z',
            },
          ],
        }),
      });

      render(
        <BrowserRouter>
          <QuizResultsList />
        </BrowserRouter>
      );

      await waitFor(() => {
        expect(screen.getByText('Ron Weasley')).toBeInTheDocument();
      });

      expect(screen.getByText('Showing 1–2 of 2')).toBeInTheDocument();
      expect(screen.getByText('Draco Malfoy')).toBeInTheDocument();
      expect(screen.getByText('Passed')).toBeInTheDocument();
      expect(screen.getByText('Failed')).toBeInTheDocument();
      expect(screen.getByText('50%')).toBeInTheDocument(); // 1 of 2 passed = 50%
      fireEvent.change(screen.getByRole('combobox', { name: 'Rows per page' }), {
        target: { value: '50' },
      });
      await waitFor(() => {
        expect(global.fetch).toHaveBeenCalledWith(
          expect.stringContaining('page_size=50'),
          expect.any(Object)
        );
      });
      expect(screen.queryByRole('button', { name: /Print Selected|Print All Filtered/ })).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Print result for Ron Weasley' }));
      expect(openSpy).toHaveBeenCalledWith(
        '/app/teacher/results/print/?attempt_ids=1',
        '_blank',
        'noopener,noreferrer'
      );
      const formatSelect = await screen.findByRole('combobox', { name: 'Export format' });
      expect(within(formatSelect).getByRole('option', { name: 'Print filtered results' })).toBeInTheDocument();
      fireEvent.change(formatSelect, { target: { value: 'print' } });
      fireEvent.click(screen.getByRole('button', { name: 'Print filtered results' }));
      expect(openSpy).toHaveBeenCalledWith(
        '/app/teacher/results/print/?attempt_ids=1&attempt_ids=2',
        '_blank',
        'noopener,noreferrer'
      );
      expect(global.fetch).not.toHaveBeenCalledWith(
        expect.stringContaining('/api/v1/teacher/results/export/'),
        expect.anything()
      );
    });

    it('requires a quiz selection and displays export API errors', async () => {
      const fetchMock = vi.fn().mockImplementation((input: RequestInfo | URL) => {
        const path = String(input);
        const body = path.includes('/api/v1/teacher/results/export/')
          ? { message: 'Select one quiz to export.' }
          : path.includes('/api/v1/teacher/quizzes/')
            ? {
                count: 1,
                results: [{
                  id: 5,
                  title: 'Arithmancy Quiz',
                  subject_name: 'Math',
                  academic_year: '2026/2027',
                  term: 'Term 1',
                  status: 'published',
                  duration_minutes: 30,
                  total_questions: 1,
                  total_marks: 10,
                  total_attempts: 1,
                  avg_score: 8,
                  created_at: null,
                }],
              }
            : path.includes('/api/v1/teacher/quiz-options/')
              ? {
                  classes: [{ id: 3, name: 'Class 3A' }],
                  academic_years: [{ id: 7, name: '2026/2027' }],
                  terms: [{ id: 8, academic_year_id: 7, name: 'Term 1' }],
                  is_admin: false,
                }
              : { count: 0, results: [] };
        const ok = !path.includes('/api/v1/teacher/results/export/');
        return Promise.resolve({
          ok,
          status: ok ? 200 : 400,
          statusText: ok ? 'OK' : 'Bad Request',
          json: async () => body,
        });
      });
      global.fetch = fetchMock as typeof fetch;

      render(
        <MemoryRouter>
          <QuizResultsList />
        </MemoryRouter>
      );

      const quizSelect = await screen.findByRole('combobox', { name: 'Export quiz' });
      expect(screen.getByRole('button', { name: 'Download XLSX' })).toBeDisabled();
      expect(screen.queryByText('Export preview')).not.toBeInTheDocument();
      const filterDetails = screen.getByText('Filters and export').closest('details');
      const filterSummary = screen.getByText('Filters and export').closest('summary');
      expect(filterDetails).toHaveAttribute('open');
      fireEvent.click(filterSummary as HTMLElement);
      expect(filterDetails).not.toHaveAttribute('open');
      fireEvent.click(filterSummary as HTMLElement);
      expect(filterDetails).toHaveAttribute('open');
      fireEvent.change(quizSelect, { target: { value: '5' } });
      expect(quizSelect).toHaveValue('5');

      fireEvent.change(screen.getByRole('combobox', { name: 'Export class' }), {
        target: { value: '3' },
      });
      fireEvent.change(screen.getByRole('combobox', { name: 'Export academic year' }), {
        target: { value: '7' },
      });
      fireEvent.change(screen.getByRole('combobox', { name: 'Export term' }), {
        target: { value: '8' },
      });
      fireEvent.change(screen.getByRole('combobox', { name: 'Export attempt rule' }), {
        target: { value: 'latest' },
      });
      fireEvent.click(screen.getByLabelText('Include pending grading'));
      await waitFor(() => {
        const tableRequest = fetchMock.mock.calls
          .map(([input]) => String(input))
          .filter((url) => url.startsWith('/api/v1/teacher/results/?'))
          .pop();
        const params = new URLSearchParams(tableRequest?.split('?')[1]);
        expect(params.get('quiz_id')).toBe('5');
        expect(params.get('class_id')).toBe('3');
        expect(params.get('academic_year_id')).toBe('7');
        expect(params.get('term_id')).toBe('8');
        expect(params.get('attempt')).toBe('latest');
        expect(params.get('include_pending')).toBe('1');
      });

      fireEvent.click(screen.getByRole('button', { name: 'Download XLSX' }));

      expect(await screen.findByText('Select one quiz to export.')).toBeInTheDocument();
    });
  });

  describe('GradingQueue Component', () => {
    it('renders attempts awaiting evaluation with essay counts', async () => {
      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          count: 1,
          results: [
            {
              id: 88,
              quiz_id: 12,
              quiz_title: 'History of Magic Essay',
              student_name: 'Harry Potter',
              admission_number: 'STD-001',
              class_name: 'Class 4B',
              submitted_at: '2026-11-06T16:00:00Z',
              ungraded_responses_count: 2,
              is_graded: false,
            },
          ],
        }),
      });

      render(
        <BrowserRouter>
          <GradingQueue />
        </BrowserRouter>
      );

      await waitFor(() => {
        expect(screen.getByText('Harry Potter')).toBeInTheDocument();
      });

      expect(screen.getByText('History of Magic Essay')).toBeInTheDocument();
      expect(screen.getByText('Showing 1–1 of 1')).toBeInTheDocument();
      expect(screen.getByText('2 responses')).toBeInTheDocument();
      fireEvent.change(screen.getByRole('combobox', { name: 'Rows per page' }), {
        target: { value: '50' },
      });
      await waitFor(() => {
        expect(global.fetch).toHaveBeenCalledWith(
          expect.stringContaining('page_size=50'),
          expect.any(Object)
        );
      });
      expect(screen.getByRole('link', { name: /Grade/i })).toHaveAttribute(
        'href',
        '/teacher/grading/88'
      );
    });

    it('can reopen completed attempts to edit their grades', async () => {
      const fetchMock = vi.fn().mockImplementation((input: RequestInfo | URL) => {
        const includeGraded = String(input).includes('include_graded=1');
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({
            count: 1,
            results: [{
              id: 89,
              quiz_id: 12,
              quiz_title: 'History of Magic Essay',
              student_name: 'Harry Potter',
              admission_number: 'STD-001',
              class_name: 'Class 4B',
              submitted_at: '2026-11-06T16:00:00Z',
              ungraded_responses_count: 0,
              is_graded: includeGraded,
            }],
          }),
        });
      });
      global.fetch = fetchMock as typeof fetch;

      render(
        <BrowserRouter>
          <GradingQueue />
        </BrowserRouter>
      );

      await screen.findByText('Harry Potter');
      fireEvent.click(screen.getByRole('button', { name: 'Show completed' }));

      expect(await screen.findByRole('heading', { name: 'Completed Manual Grades' })).toBeInTheDocument();
      expect(await screen.findByRole('link', { name: 'Edit grade →' })).toHaveAttribute(
        'href',
        '/teacher/grading/89'
      );
      expect(screen.getByText('All graded')).toBeInTheDocument();
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringContaining('/api/v1/teacher/grading/?include_graded=1'),
        expect.any(Object)
      );
    });

    describe('GradingAttempt Component', () => {
      it('loads auto-graded responses when the teacher enables the toggle', async () => {
        const fetchMock = vi.fn().mockImplementation((url: string) => Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({
            id: 88,
            quiz_id: 12,
            quiz_title: 'History Quiz',
            student_name: 'Harry Potter',
            admission_number: 'STD-001',
            score: 1,
            total_marks: 2,
            responses: String(url).includes('include_auto=1')
              ? [{
                  id: 502,
                  question_text: 'Which answer is correct?',
                  question_type: 'multiple_choice',
                  question_marks: 1,
                  marks_awarded: 1,
                  auto_marks_awarded: 1,
                  overridden: false,
                  text_answer: '',
                  student_answer: 'First',
                  grading_notes: '',
                  is_graded: false,
                }]
              : [],
          }),
        }));
        global.fetch = fetchMock as typeof fetch;

        render(
          <MemoryRouter initialEntries={['/teacher/grading/88']}>
            <Routes>
              <Route path="/teacher/grading/:attemptId" element={<GradingAttempt />} />
            </Routes>
          </MemoryRouter>
        );

        const toggle = await screen.findByRole('checkbox', { name: 'Show auto-graded answers' });
        fireEvent.click(toggle);

        expect(await screen.findByText('Auto score: 1/1')).toBeInTheDocument();
        expect(screen.getByText('Auto-graded')).toBeInTheDocument();
        expect(fetchMock).toHaveBeenCalledWith(
          '/api/v1/teacher/grading/88/?include_auto=1',
          expect.anything()
        );
      });

      it('updates a completed manual grade and its feedback through the response endpoint', async () => {
        let response = {
          id: 501,
          question_text: 'Order the preparation steps.',
          question_type: 'ordering',
          question_marks: 5,
          marks_awarded: 2,
          text_answer: '',
          student_answer: ['Measure the ingredients', 'Mix them'],
          grading_notes: 'Initial feedback',
          is_graded: true,
        };
        const fetchMock = vi.fn().mockImplementation((_url: string, options?: RequestInit) => {
          if (options?.method === 'POST') {
            const body = JSON.parse(String(options.body));
            response = {
              ...response,
              marks_awarded: body.marks_awarded,
              grading_notes: body.grading_notes,
              is_graded: true,
            };
            return Promise.resolve({
              ok: true,
              status: 200,
              json: async () => ({ success: true, message: 'Response graded successfully.' }),
            });
          }
          return Promise.resolve({
            ok: true,
            status: 200,
            json: async () => ({
              id: 88,
              quiz_id: 12,
              quiz_title: 'History of Magic Essay',
              student_name: 'Harry Potter',
              admission_number: 'STD-001',
              score: response.marks_awarded,
              total_marks: 5,
              responses: [response],
            }),
          });
        });
        global.fetch = fetchMock as typeof fetch;

        render(
          <MemoryRouter initialEntries={['/teacher/grading/88']}>
            <Routes>
              <Route path="/teacher/grading/:attemptId" element={<GradingAttempt />} />
            </Routes>
          </MemoryRouter>
        );

        fireEvent.change(await screen.findByLabelText('Marks (maximum 5)'), {
          target: { value: '4' },
        });
        fireEvent.change(screen.getByLabelText('Grading notes'), {
          target: { value: 'Good explanation.' },
        });
        fireEvent.click(screen.getByRole('button', { name: 'Update grade' }));

        expect(screen.getByText('Ordering response 1')).toBeInTheDocument();
        expect(screen.getByText(/Measure the ingredients/)).toBeInTheDocument();
        expect(await screen.findByText('Response graded successfully.')).toBeInTheDocument();
        expect(fetchMock).toHaveBeenCalledWith(
          '/api/v1/teacher/responses/501/grade/',
          expect.objectContaining({ method: 'POST' })
        );
        const gradeCall = fetchMock.mock.calls.find(([url, options]) =>
          url === '/api/v1/teacher/responses/501/grade/' && options?.method === 'POST'
        );
        expect(JSON.parse(String(gradeCall?.[1]?.body))).toEqual({
          marks_awarded: 4,
          grading_notes: 'Good explanation.',
        });
      });
    });
  });
});
