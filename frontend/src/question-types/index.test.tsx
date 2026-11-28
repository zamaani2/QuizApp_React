import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import {
  getQuestionType,
  isQuestionAnswered,
} from './index';
import type { StudentQuestionResponse, StudentTakeQuestion } from '../types/student';

const emptyResponse: StudentQuestionResponse = {
  selected_choice_id: null,
  selected_choice_ids: [],
  text_answer: '',
};

describe('question type registry', () => {
  it('renders multiple-correct choices as a checkbox group', () => {
    const onChange = vi.fn();
    const Player = getQuestionType('multiple_choice').Player;
    const question: StudentTakeQuestion = {
      id: 1,
      order: 1,
      question_type: 'multiple_choice',
      question_text: 'Select all that apply',
      marks: 2,
      config: { allow_multiple: true },
      choices: [{ id: 10, choice_text: 'First' }, { id: 20, choice_text: 'Second' }],
    };

    render(<Player question={question} response={emptyResponse} onChange={onChange} />);
    fireEvent.click(screen.getByRole('checkbox', { name: 'First' }));

    expect(onChange).toHaveBeenCalledWith({
      selected_choice_id: null,
      selected_choice_ids: [10],
      answer_data: { choice_ids: [10] },
    });
  });

  it('renders true/false questions as a selectable choice group', () => {
    const onChange = vi.fn();
    const Player = getQuestionType('true_false').Player;
    const question: StudentTakeQuestion = {
      id: 6,
      order: 1,
      question_type: 'true_false',
      question_text: 'The Earth orbits the Sun.',
      marks: 1,
      choices: [{ id: 1, choice_text: 'True' }, { id: 2, choice_text: 'False' }],
    };

    render(<Player question={question} response={emptyResponse} onChange={onChange} />);
    fireEvent.click(screen.getByRole('radio', { name: 'True' }));

    expect(onChange).toHaveBeenCalledWith({
      selected_choice_id: 1,
      selected_choice_ids: [1],
      answer_data: { choice_ids: [1] },
    });
  });

  it.each(['short_answer', 'essay'] as const)(
    'renders %s responses as labeled text fields',
    (questionType) => {
      const onChange = vi.fn();
      const Player = getQuestionType(questionType).Player;
      const question: StudentTakeQuestion = {
        id: 7,
        order: 1,
        question_type: questionType,
        question_text: 'Write your response.',
        marks: 2,
        choices: [],
      };

      render(<Player question={question} response={emptyResponse} onChange={onChange} />);
      fireEvent.change(screen.getByRole('textbox'), { target: { value: 'A response' } });

      expect(screen.getByRole('textbox')).toBeInTheDocument();
      expect(onChange).toHaveBeenCalledWith({
        text_answer: 'A response',
        answer_data: { text: 'A response' },
      }, false);
    }
  );

  it('saves matching selections and exposes keyboard-operable controls', () => {
    const onChange = vi.fn();
    const Player = getQuestionType('matching').Player;
    const question: StudentTakeQuestion = {
      id: 2,
      order: 1,
      question_type: 'matching',
      question_text: 'Match each item',
      marks: 2,
      choices: [],
      config: {
        pairs: [{ id: 'left:a', text: 'A' }],
        right_options: [{ id: 'right:x', text: 'X' }],
      },
    };

    render(<Player question={question} response={emptyResponse} onChange={onChange} />);
    expect(screen.getByRole('group', { name: 'Match items' })).toBeInTheDocument();
    fireEvent.change(screen.getByRole('combobox', { name: 'Match for A' }), {
      target: { value: 'right:x' },
    });

    expect(onChange).toHaveBeenCalledWith({
      answer_data: { matches: { 'left:a': 'right:x' } },
    });
    expect(isQuestionAnswered('matching', {
      ...emptyResponse,
      answer_data: { matches: { 'left:a': 'right:x' } },
    })).toBe(true);
  });

  it('prevents using the same matching option for multiple prompts', () => {
    const onChange = vi.fn();
    const Player = getQuestionType('matching').Player;
    const question: StudentTakeQuestion = {
      id: 5,
      order: 1,
      question_type: 'matching',
      question_text: 'Match each item',
      marks: 2,
      choices: [],
      config: {
        pairs: [
          { id: 'left:a', text: 'A' },
          { id: 'left:b', text: 'B' },
        ],
        right_options: [
          { id: 'right:x', text: 'X' },
          { id: 'right:y', text: 'Y' },
        ],
      },
    };

    const { rerender } = render(
      <Player question={question} response={emptyResponse} onChange={onChange} />
    );
    fireEvent.change(screen.getByRole('combobox', { name: 'Match for A' }), {
      target: { value: 'right:x' },
    });

    rerender(
      <Player
        question={question}
        response={{
          ...emptyResponse,
          answer_data: { matches: { 'left:a': 'right:x' } },
        }}
        onChange={onChange}
      />
    );

    const secondMatch = screen.getByRole('combobox', { name: 'Match for B' });
    expect(within(secondMatch).getByRole('option', { name: 'X' })).toBeDisabled();
    expect(within(secondMatch).getByRole('option', { name: 'Y' })).toBeEnabled();
  });

  it('renders fill-in-the-blank answers as separate labelled fields', () => {
    const Player = getQuestionType('fill_blank').Player;
    const question: StudentTakeQuestion = {
      id: 4,
      order: 1,
      question_type: 'fill_blank',
      question_text: 'Complete the sentence',
      marks: 2,
      choices: [],
      config: { blank_count: 2 },
    };

    render(<Player question={question} response={emptyResponse} onChange={vi.fn()} />);

    expect(screen.getByLabelText('Blank 1')).toBeInTheDocument();
    expect(screen.getByLabelText('Blank 2')).toBeInTheDocument();
  });

  it('reorders items using focusable move buttons', () => {
    const onChange = vi.fn();
    const Player = getQuestionType('ordering').Player;
    const question: StudentTakeQuestion = {
      id: 3,
      order: 1,
      question_type: 'ordering',
      question_text: 'Order the steps',
      marks: 2,
      choices: [],
      config: {
        items: [
          { id: 'item:0', text: 'First' },
          { id: 'item:1', text: 'Second' },
        ],
      },
    };

    render(<Player question={question} response={emptyResponse} onChange={onChange} />);
    expect(screen.getByRole('list', { name: 'Reorder items' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Move Second up' }));

    expect(onChange).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Confirm this order' }));
    expect(onChange).toHaveBeenCalledWith({
      text_answer: 'item:1;item:0',
      answer_data: { items: ['item:1', 'item:0'] },
    }, true);
    expect(isQuestionAnswered('ordering', {
      selected_choice_id: null,
      selected_choice_ids: [],
      text_answer: '',
      answer_data: { items: ['item:1', 'item:0'] },
    })).toBe(true);
    expect(isQuestionAnswered('ordering', emptyResponse)).toBe(false);
  });

  it('omits empty correct answers from review output', () => {
    const Review = getQuestionType('essay').Review;

    render(<Review answer="A student response" correctAnswer="" showCorrectAnswers />);

    expect(screen.getByText('A student response')).toBeInTheDocument();
    expect(screen.queryByText(/Correct answer:/)).not.toBeInTheDocument();
  });
});
