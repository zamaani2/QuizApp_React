import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { QuestionContent } from './QuestionContent';

describe('QuestionContent', () => {
  it('formats Markdown paragraphs, headings, emphasis, lists, and line breaks', () => {
    const { container } = render(
      <QuestionContent
        text={[
          '## Instructions',
          '',
          'Read the **bold** and *italic* terms.',
          'Keep this on a new line.',
          '',
          '- First step',
          '- Second step',
        ].join('\n')}
      />
    );

    expect(screen.getByRole('heading', { name: 'Instructions' })).toBeInTheDocument();
    expect(screen.getByText('bold').tagName).toBe('STRONG');
    expect(screen.getByText('italic').tagName).toBe('EM');
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
    expect(container.querySelector('br')).toBeInTheDocument();
  });

  it('renders Markdown inline in compact question summaries', () => {
    const { container } = render(
      <button type="button">
        <QuestionContent compact text={'**Question**\nSecond line'} />
      </button>
    );

    expect(container.querySelector('button > span.question-content')).toBeInTheDocument();
    expect(screen.getByText('Question').closest('strong')).toBeInTheDocument();
    expect(container.querySelector('button div')).not.toBeInTheDocument();
  });

  it('renders Markdown table rows and alignment as an accessible table', () => {
    render(
      <QuestionContent
        text={[
          'Use the spreadsheet data below:',
          '',
          '| Product | Quantity | Unit Price |',
          '| :--- | ---: | ---: |',
          '| Notebooks | 50 | $2.50 |',
          '| Pens | 100 | $0.75 |',
          '',
          'Calculate the total inventory value.',
        ].join('\n')}
      />
    );

    expect(screen.getByText('Use the spreadsheet data below:')).toBeInTheDocument();
    expect(screen.getByRole('table')).toBeInTheDocument();
    expect(screen.getAllByRole('columnheader')).toHaveLength(3);
    expect(screen.getByRole('cell', { name: 'Notebooks' })).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: '$0.75' })).toBeInTheDocument();
    expect(screen.getByText('Calculate the total inventory value.')).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Quantity' })).toHaveStyle({ textAlign: 'right' });
    expect(screen.getByRole('table')).toHaveClass('question-content__table');
  });

  it('keeps HTML in cells as text rather than interpreting it', () => {
    render(
      <QuestionContent text={'| Item | Note |\n| --- | --- |\n| Pen | <img src=x onerror=alert(1)> |'} />
    );

    expect(screen.getByText('<img src=x onerror=alert(1)>')).toBeInTheDocument();
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
  });
});
