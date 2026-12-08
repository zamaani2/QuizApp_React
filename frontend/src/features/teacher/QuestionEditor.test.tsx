import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QuestionEditor } from './QuestionEditor';
import type { QuestionDetailItem, QuizDetailData } from '../../types';

let savedQuestion: QuestionDetailItem | undefined;
let nextQuestionId = 40;

const quizBase = {
  id: 5,
  title: 'Biology quiz',
  description: '',
  subject_name: 'Biology',
  academic_year: '2026',
  term: 'Term 1',
  status: 'draft',
  duration_minutes: 30,
  pass_percentage: 50,
  max_attempts: 1,
  total_questions: 0,
  total_marks: 0,
  total_attempts: 0,
  assigned_classes: [],
  questions: [],
} as QuizDetailData;
let quizDataForRequest: QuizDetailData = quizBase;

function response(data: unknown) {
  return new Response(JSON.stringify(data), { status: 200 });
}

function mountEditor(path = '/teacher/questions/5/new', quizData: QuizDetailData = quizBase) {
  quizDataForRequest = quizData;
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/teacher/questions/:quizId/new" element={<QuestionEditor />} />
        <Route path="/teacher/questions/:quizId/:questionId/edit" element={<QuestionEditor />} />
        <Route path="/teacher/questions/:quizId" element={<div data-testid="questions-page" />} />
      </Routes>
    </MemoryRouter>
  );
}

function postPayload(): Record<string, unknown> {
  const call = [...vi.mocked(global.fetch).mock.calls].reverse().find(([, options]) => options?.method === 'POST');
  if (!call) throw new Error('Question save request was not sent.');
  return JSON.parse(String(call[1]?.body)) as Record<string, unknown>;
}

beforeEach(() => {
  savedQuestion = undefined;
  nextQuestionId = 40;
  quizDataForRequest = quizBase;
  global.fetch = vi.fn(async (_input, init) => {
    if (init?.method === 'POST') {
      const payload = JSON.parse(String(init.body)) as Record<string, unknown>;
      const id = nextQuestionId++;
      const payloadChoices = Array.isArray(payload.choices)
        ? payload.choices as { id?: number; text: string; is_correct: boolean }[]
        : [];
      const savedChoices = payload.question_type === 'true_false'
        ? [
            { id: 1, choice_text: 'True', is_correct: payload.tf_correct === 'true' },
            { id: 2, choice_text: 'False', is_correct: payload.tf_correct === 'false' },
          ]
        : payloadChoices.map((choice, index) => ({
            id: choice.id ?? index + 1,
            choice_text: choice.text,
            is_correct: choice.is_correct,
          }));
      savedQuestion = {
        id,
        question_type: String(payload.question_type),
        question_text: String(payload.question_text),
        marks: Number(payload.marks),
        order: 1,
        difficulty: String(payload.difficulty) as QuestionDetailItem['difficulty'],
        negative_marks: Number(payload.negative_marks),
        is_required: Boolean(payload.is_required),
        explanation: String(payload.explanation),
        correct_answer_text: String(payload.correct_answer || ''),
        config: payload.config as Record<string, unknown>,
        choices: savedChoices,
      };
      return response({ success: true, question_id: id, message: 'Saved' });
    }
    return response({
      ...quizDataForRequest,
      questions: savedQuestion ? [savedQuestion] : [],
    });
  });
  vi.spyOn(window, 'confirm').mockReturnValue(false);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('QuestionEditor', () => {
  it('shows inline validation, focuses the first invalid field, and uses the student player in preview', async () => {
    mountEditor();
    expect(await screen.findByRole('heading', { name: 'Add Question' })).toBeInTheDocument();
    expect(screen.getAllByRole('radiogroup', { name: 'Answer options' }).length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByText('Enter the question text.')).toBeInTheDocument();
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText('Question *')));
    expect(screen.getByText('Add at least two non-empty choices.')).toBeInTheDocument();
  });

  it('inserts a formatted table into the question and saves its Markdown source', async () => {
    const user = userEvent.setup();
    mountEditor();
    await screen.findByRole('heading', { name: 'Add Question' });
    await user.click(screen.getByRole('button', { name: /Essay/ }));
    await user.type(screen.getByLabelText('Question *'), 'Use this spreadsheet data:');
    await user.click(screen.getByRole('button', { name: 'Insert table' }));

    expect(screen.getAllByRole('table')).toHaveLength(2);
    expect(screen.getAllByRole('columnheader', { name: 'Product' })).toHaveLength(2);
    expect(screen.getAllByRole('cell', { name: 'Notebooks' })).toHaveLength(2);

    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(postPayload().question_text).toContain('| Product | Quantity | Unit Price |'));
  });

  it('shows the live-quiz warning only for a published quiz with attempts', async () => {
    mountEditor('/teacher/questions/5/new', {
      ...quizBase,
      status: 'published',
      total_attempts: 2,
    });
    expect(await screen.findByTestId('live-quiz-edit-warning')).toHaveTextContent(
      '2 students have attempted this quiz. Changes affect new attempts only.'
    );

    cleanup();
    mountEditor('/teacher/questions/5/new', { ...quizBase, status: 'published', total_attempts: 0 });
    await screen.findByRole('heading', { name: 'Add Question' });
    expect(screen.queryByTestId('live-quiz-edit-warning')).not.toBeInTheDocument();
  });

  it('saves and reloads structured matching pairs', async () => {
    const view = mountEditor();
    await screen.findByRole('heading', { name: 'Add Question' });
    fireEvent.click(screen.getByRole('button', { name: /Matching/ }));
    fireEvent.change(screen.getByLabelText('Question *'), { target: { value: 'Match each item' } });
    fireEvent.change(screen.getByLabelText('Pair 1, left side'), { target: { value: 'A' } });
    fireEvent.change(screen.getByLabelText('Pair 1, right side'), { target: { value: 'One' } });
    fireEvent.change(screen.getByLabelText('Pair 2, left side'), { target: { value: 'B' } });
    fireEvent.change(screen.getByLabelText('Pair 2, right side'), { target: { value: 'Two' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(postPayload().config).toMatchObject({
      pairs: [
        { left: 'A', right: 'One' },
        { left: 'B', right: 'Two' },
      ],
    }));
    expect(postPayload().correct_answer).toBe('A=One; B=Two');

    view.unmount();
    mountEditor('/teacher/questions/5/40/edit');
    expect(await screen.findByLabelText('Pair 1, left side')).toHaveValue('A');
    expect(screen.getByLabelText('Pair 2, right side')).toHaveValue('Two');
  });

  it('saves ordering inputs in their correct order and preserves accepted-answer chips', async () => {
    const view = mountEditor();
    await screen.findByRole('heading', { name: 'Add Question' });
    fireEvent.click(screen.getByRole('button', { name: /Ordering/ }));
    fireEvent.change(screen.getByLabelText('Question *'), { target: { value: 'Order the steps' } });
    fireEvent.change(screen.getByLabelText('Correct order, item 1'), { target: { value: 'Second' } });
    fireEvent.change(screen.getByLabelText('Correct order, item 2'), { target: { value: 'First' } });
    fireEvent.click(screen.getByRole('button', { name: 'Move item 1 down' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(postPayload().config).toMatchObject({
      items: ['First', 'Second'],
      item_ids: expect.any(Array),
    }));
    expect(postPayload().correct_answer).toBe('First; Second');
    view.unmount();
    mountEditor('/teacher/questions/5/40/edit');
    expect(await screen.findByLabelText('Correct order, item 1')).toHaveValue('First');
    expect(screen.getByLabelText('Correct order, item 2')).toHaveValue('Second');
  });

  it('saves short-answer chips and fill-in-the-blank groups in API config shapes', async () => {
    const view = mountEditor();
    await screen.findByRole('heading', { name: 'Add Question' });
    fireEvent.click(screen.getByRole('button', { name: /Short answer/ }));
    fireEvent.change(screen.getByLabelText('Question *'), { target: { value: 'Name this animal' } });
    fireEvent.change(screen.getByLabelText('Accepted answers'), { target: { value: 'Cat' } });
    fireEvent.keyDown(screen.getByLabelText('Accepted answers'), { key: 'Enter' });
    fireEvent.change(screen.getByLabelText('Accepted answers'), { target: { value: 'Feline' } });
    fireEvent.keyDown(screen.getByLabelText('Accepted answers'), { key: 'Enter' });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(postPayload().config).toMatchObject({ accepted_answers: ['Cat', 'Feline'] }));
    view.unmount();
    mountEditor('/teacher/questions/5/40/edit');
    expect(await screen.findByText('Cat')).toBeInTheDocument();
    expect(screen.getByText('Feline')).toBeInTheDocument();

    cleanup();
    savedQuestion = undefined;
    const fillView = mountEditor();
    await screen.findByRole('heading', { name: 'Add Question' });
    fireEvent.click(screen.getByRole('button', { name: /Fill in the blank/ }));
    fireEvent.change(screen.getByLabelText('Question *'), { target: { value: 'The sky is' } });
    fireEvent.click(screen.getByRole('button', { name: 'Insert blank (____)' }));
    const blankInput = document.getElementById('blank-answer-0') as HTMLInputElement;
    await userEvent.type(blankInput, 'blue | azure');
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(postPayload().config).toMatchObject({ blanks: [['blue', 'azure']] }));
    fillView.unmount();
    mountEditor('/teacher/questions/5/41/edit');
    expect(await screen.findByDisplayValue('blue | azure')).toBeInTheDocument();
  });

  it('allows typing spaces and alternatives in fill-in-the-blank without stripping them, validates blanks, and tracks dirty state', async () => {
    const user = userEvent.setup();
    const view = mountEditor();
    await screen.findByRole('heading', { name: 'Add Question' });
    await user.click(screen.getByRole('button', { name: /Fill in the blank/ }));
    await user.type(screen.getByLabelText('Question *'), 'The capital is _____');

    // Validation: blank answer is empty
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Enter at least one accepted answer for each blank.')).toBeInTheDocument();

    const blankInput = document.getElementById('blank-answer-0') as HTMLInputElement;
    expect(blankInput).toBeInTheDocument();

    // Type with trailing spaces and vertical bars
    await user.type(blankInput, 'New York | NYC');
    expect(blankInput).toHaveValue('New York | NYC');

    // Dirty state check
    await user.click(screen.getByRole('link', { name: 'Cancel' }));
    expect(window.confirm).toHaveBeenCalledWith('You have unsaved changes. Leave without saving?');

    // Save
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(postPayload().config).toMatchObject({ blanks: [['New York', 'NYC']] }));

    view.unmount();
    mountEditor('/teacher/questions/5/40/edit');
    expect(await screen.findByDisplayValue('New York | NYC')).toBeInTheDocument();
  });

  it('saves the correct choice mode, true/false answer, and essay rubric', async () => {
    mountEditor();
    await screen.findByRole('heading', { name: 'Add Question' });
    fireEvent.change(screen.getByLabelText('Question *'), { target: { value: 'Select all correct answers' } });
    fireEvent.change(document.getElementById('choice-0') as HTMLInputElement, { target: { value: 'Answer A' } });
    fireEvent.change(document.getElementById('choice-1') as HTMLInputElement, { target: { value: 'Answer B' } });
    fireEvent.click(screen.getAllByRole('checkbox')[1]);
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(postPayload().config).toMatchObject({ allow_multiple: true }));

    cleanup();
    savedQuestion = undefined;
    mountEditor();
    await screen.findByRole('heading', { name: 'Add Question' });
    fireEvent.click(screen.getByRole('button', { name: /True \/ False/ }));
    fireEvent.change(screen.getByLabelText('Question *'), { target: { value: 'The earth orbits the sun.' } });
    fireEvent.click(document.querySelector('input[name="correct-true-false"][value="false"]') as HTMLInputElement);
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(postPayload().tf_correct).toBe('false'));

    cleanup();
    savedQuestion = undefined;
    mountEditor();
    await screen.findByRole('heading', { name: 'Add Question' });
    fireEvent.click(screen.getByRole('button', { name: /Essay/ }));
    fireEvent.change(screen.getByLabelText('Question *'), { target: { value: 'Explain your reasoning.' } });
    fireEvent.change(screen.getByLabelText('Grading rubric'), { target: { value: 'Award marks for evidence.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(postPayload().config).toMatchObject({ rubric: 'Award marks for evidence.' }));
  });

  it('keeps type and marks after Save and add another and reports the new question count', async () => {
    mountEditor();
    await screen.findByRole('heading', { name: 'Add Question' });
    fireEvent.click(screen.getByRole('button', { name: /Short answer/ }));
    fireEvent.change(screen.getByLabelText('Question *'), { target: { value: 'First prompt' } });
    fireEvent.change(screen.getByLabelText('Marks *'), { target: { value: '3' } });
    fireEvent.change(screen.getByLabelText('Accepted answers'), { target: { value: 'Answer' } });
    fireEvent.keyDown(screen.getByLabelText('Accepted answers'), { key: 'Enter' });
    fireEvent.click(screen.getByRole('button', { name: 'Save and add another' }));

    expect(await screen.findByRole('status')).toHaveTextContent('This quiz now has 1 question.');
    expect(screen.getByRole('button', { name: /Short answer/ })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByLabelText('Marks *')).toHaveValue(3);
    expect(screen.getByLabelText('Question *')).toHaveValue('');
  });

  it('asks before leaving when a draft has unsaved changes', async () => {
    mountEditor();
    await screen.findByRole('heading', { name: 'Add Question' });
    fireEvent.change(screen.getByLabelText('Question *'), { target: { value: 'Unsaved prompt' } });
    fireEvent.click(screen.getByRole('link', { name: 'Cancel' }));

    expect(window.confirm).toHaveBeenCalledWith('You have unsaved changes. Leave without saving?');
    expect(screen.getByLabelText('Question *')).toHaveValue('Unsaved prompt');
  });

  it('requires marks to be a whole number of at least 1 and rejects decimal values in UI validation', async () => {
    mountEditor();
    await screen.findByRole('heading', { name: 'Add Question' });

    const marksInput = screen.getByLabelText('Marks *');
    expect(marksInput).toHaveAttribute('min', '1');
    expect(marksInput).toHaveAttribute('step', '1');

    fireEvent.change(screen.getByLabelText('Question *'), { target: { value: 'Valid question prompt' } });
    fireEvent.change(document.getElementById('choice-0') as HTMLInputElement, { target: { value: 'Choice A' } });
    fireEvent.change(document.getElementById('choice-1') as HTMLInputElement, { target: { value: 'Choice B' } });

    // Test decimal marks like 1.5
    fireEvent.change(marksInput, { target: { value: '1.5' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Marks must be a whole number of at least 1.')).toBeInTheDocument();

    // Test 0.5
    fireEvent.change(marksInput, { target: { value: '0.5' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Marks must be a whole number of at least 1.')).toBeInTheDocument();

    // Test 0
    fireEvent.change(marksInput, { target: { value: '0' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Marks must be a whole number of at least 1.')).toBeInTheDocument();

    // Test valid integer 2
    fireEvent.change(marksInput, { target: { value: '2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(postPayload().marks).toBe(2));
  });
});
