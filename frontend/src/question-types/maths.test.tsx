import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MathText } from '../components/common/MathText';
import { QuestionEditor } from '../features/teacher/QuestionEditor';
import { getQuestionType, isQuestionAnswered } from './index';
import type { StudentQuestionResponse, StudentTakeQuestion } from '../types/student';
import * as mathRender from '../utils/mathRender';

const emptyResponse: StudentQuestionResponse = {
  selected_choice_id: null,
  selected_choice_ids: [],
  text_answer: '',
};

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('MathText KaTeX rendering, lazy-loading, and sanitisation', () => {
  it('does not lazy-load KaTeX when text contains no math', () => {
    const loadSpy = vi.spyOn(mathRender, 'loadKatex');

    render(<MathText text="Plain text costing $5 and $10 or \$20." />);

    expect(screen.getByText('Plain text costing $5 and $10 or $20.')).toBeInTheDocument();
    expect(loadSpy).not.toHaveBeenCalled();
  });

  it('renders inline ($...$) and display ($$...$$) math with KaTeX', async () => {
    const { container } = render(
      <MathText text={'Solve $x^2 + 1$ and $$\\frac{1}{2}$$'} />
    );

    await waitFor(() => {
      expect(container.querySelector('[data-math-inline="true"] .katex')).toBeInTheDocument();
      expect(container.querySelector('[data-math-display="true"] .katex-display')).toBeInTheDocument();
    });
  });

  it('renders math in multiple choice options', async () => {
    const Player = getQuestionType('multiple_choice').Player;
    const question: StudentTakeQuestion = {
      id: 11,
      order: 1,
      question_type: 'multiple_choice',
      question_text: 'Pick $\\frac{1}{2}$',
      marks: 1,
      choices: [
        { id: 1, choice_text: '$\\frac{1}{2}$' },
        { id: 2, choice_text: '$\\frac{1}{3}$' },
      ],
    };

    const { container } = render(
      <Player question={question} response={emptyResponse} onChange={vi.fn()} />
    );

    await waitFor(() => {
      expect(container.querySelectorAll('.katex').length).toBeGreaterThanOrEqual(2);
    });
  });

  it('sanitises unsafe HTML and blocks untrusted KaTeX commands', async () => {
    const cleaned = mathRender.sanitizeKatexHtml(
      '<span class="katex" onclick="alert(1)" style="color:red;background:url(javascript:alert(1))">ok</span>'
      + '<script>alert(1)</script><a href="javascript:alert(1)">bad</a><img src="x" onerror="alert(1)" />'
    );
    expect(cleaned).not.toContain('<script');
    expect(cleaned).not.toContain('<a ');
    expect(cleaned).not.toContain('<img');
    expect(cleaned).not.toContain('onclick');
    expect(cleaned).not.toContain('onerror');
    expect(cleaned).not.toContain('javascript:');
    expect(cleaned).not.toContain('url(');
    expect(cleaned).toContain('ok');

    const { container } = render(
      <MathText text={'$\\href{javascript:alert(1)}{click}$'} />
    );
    await waitFor(() => {
      expect(container.querySelector('[data-math-inline="true"]')).toBeInTheDocument();
    });
    expect(container.querySelector('a')).not.toBeInTheDocument();
    expect(container.querySelector('[href]')).not.toBeInTheDocument();
    expect(container.querySelector('.katex-html')?.innerHTML).not.toContain('javascript:');
  });
});

describe('Numeric and MathExpression players', () => {
  it('renders MathExpressionPlayer with live preview and optional symbol keypad', async () => {
    const onChange = vi.fn();
    const Player = getQuestionType('math_expression').Player;
    const question: StudentTakeQuestion = {
      id: 21,
      order: 1,
      question_type: 'math_expression',
      question_text: 'Simplify $x + x$',
      marks: 2,
      choices: [],
      config: { answer_format: 'math_expression' },
    };

    const { rerender } = render(
      <Player question={question} response={emptyResponse} onChange={onChange} />
    );

    expect(screen.queryByRole('group', { name: 'Math symbol keypad' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Show symbol keypad' }));
    expect(screen.getByRole('group', { name: 'Math symbol keypad' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Insert Fraction' }));
    expect(onChange).toHaveBeenCalledWith({
      text_answer: '\\frac{}{}',
      answer_data: { text: '\\frac{}{}' },
    }, false);

    rerender(
      <Player
        question={question}
        response={{ ...emptyResponse, text_answer: 'x^2 + 1', answer_data: { text: 'x^2 + 1' } }}
        onChange={onChange}
      />
    );

    const preview = screen.getByTestId('math-live-preview');
    await waitFor(() => {
      expect(preview.querySelector('.katex')).toBeInTheDocument();
    });
    expect(isQuestionAnswered('math_expression', {
      ...emptyResponse,
      answer_data: { text: 'x^2 + 1' },
    })).toBe(true);
  });

  it('renders NumericPlayer with unit field when requires_unit is true', () => {
    const onChange = vi.fn();
    const Player = getQuestionType('numeric').Player;
    const question: StudentTakeQuestion = {
      id: 22,
      order: 1,
      question_type: 'numeric',
      question_text: 'Calculate velocity',
      marks: 2,
      choices: [],
      config: { answer_format: 'numeric', requires_unit: true, significant_figures: 3 },
    };

    render(
      <Player
        question={question}
        response={{ ...emptyResponse, answer_data: { text: '9.8', value: '9.8', unit: '' } }}
        onChange={onChange}
      />
    );

    expect(screen.getByText(/3 significant figures/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Unit'), { target: { value: 'm/s' } });
    expect(onChange).toHaveBeenCalledWith({
      text_answer: '9.8 m/s',
      answer_data: { text: '9.8 m/s', value: '9.8', unit: 'm/s' },
    }, false);
    expect(isQuestionAnswered('numeric', {
      ...emptyResponse,
      answer_data: { text: '9.8 m/s', value: '9.8', unit: 'm/s' },
    })).toBe(true);
  });
});

describe('QuestionEditor numeric and math_expression integration', () => {
  it('edits and saves numeric and math_expression questions with math live preview', async () => {
    const savedPayloads: Record<string, unknown>[] = [];
    global.fetch = vi.fn(async (_input, init) => {
      if (init?.method === 'POST') {
        const payload = JSON.parse(String(init.body)) as Record<string, unknown>;
        savedPayloads.push(payload);
        return new Response(JSON.stringify({ success: true, question_id: 99, message: 'Saved' }), { status: 200 });
      }
      return new Response(JSON.stringify({
        id: 5,
        title: 'Maths Quiz',
        description: '',
        subject_name: 'Maths',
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
      }), { status: 200 });
    });

    const { container } = render(
      <MemoryRouter initialEntries={['/teacher/questions/5/new']}>
        <Routes>
          <Route path="/teacher/questions/:quizId/new" element={<QuestionEditor />} />
          <Route path="/teacher/questions/:quizId" element={<div data-testid="questions-page" />} />
        </Routes>
      </MemoryRouter>
    );

    await screen.findByRole('heading', { name: 'Add Question' });

    // 1. Numeric editor
    fireEvent.click(screen.getByRole('button', { name: /Numeric/ }));
    fireEvent.change(screen.getByLabelText('Question *'), { target: { value: 'Evaluate $\\frac{1}{2}$' } });
    await waitFor(() => {
      expect(container.querySelector('.question-editor-preview--desktop .katex')).toBeInTheDocument();
    });
    fireEvent.change(screen.getByLabelText('Expected numeric value *'), { target: { value: '0.5' } });
    fireEvent.change(screen.getByLabelText('Unit (optional)'), { target: { value: 'm/s' } });
    fireEvent.change(screen.getByLabelText('Tolerance'), { target: { value: '0.01' } });
    fireEvent.change(screen.getByLabelText('Significant figures (optional)'), { target: { value: '2' } });
    fireEvent.change(screen.getByLabelText('Matching mode'), { target: { value: 'strict' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save and add another' }));

    await waitFor(() => expect(savedPayloads.length).toBe(1));
    expect(savedPayloads[0]).toMatchObject({
      question_type: 'numeric',
      correct_answer: '0.5 m/s',
      config: {
        raw_value: '0.5',
        tolerance: 0.01,
        tolerance_type: 'absolute',
        unit: 'm/s',
        significant_figures: 2,
        matching_mode: 'strict',
      },
    });

    // 2. Math expression editor
    fireEvent.click(screen.getByRole('button', { name: /Math expression/ }));
    fireEvent.change(screen.getByLabelText('Question *'), { target: { value: 'Simplify $$x + 1$$' } });
    fireEvent.change(screen.getByLabelText('Accepted expression(s)'), { target: { value: 'x + 1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add expression' }));
    fireEvent.change(screen.getByLabelText('Matching mode'), { target: { value: 'equivalent' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(savedPayloads.length).toBe(2));
    expect(savedPayloads[1]).toMatchObject({
      question_type: 'math_expression',
      correct_answer: 'x + 1',
      config: {
        accepted_answers: ['x + 1'],
        matching_mode: 'equivalent',
      },
    });
  });
});
