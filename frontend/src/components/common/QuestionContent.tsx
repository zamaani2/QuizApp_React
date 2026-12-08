import React, { useMemo } from 'react';
import { MathText } from './MathText';
import './QuestionContent.css';

type QuestionContentBlock =
  | { type: 'text'; content: string }
  | { type: 'table'; headers: string[]; alignments: ('left' | 'center' | 'right')[]; rows: string[][] };

function splitTableRow(line: string): string[] {
  let value = line.trim();
  if (value.startsWith('|')) value = value.slice(1);
  if (value.endsWith('|')) value = value.slice(0, -1);

  const cells: string[] = [];
  let cell = '';
  for (let index = 0; index < value.length; index += 1) {
    const character = value[index];
    if (character === '\\' && value[index + 1] === '|') {
      cell += '|';
      index += 1;
    } else if (character === '|') {
      cells.push(cell.trim());
      cell = '';
    } else {
      cell += character;
    }
  }
  cells.push(cell.trim());
  return cells;
}

function tableAlignment(delimiter: string): 'left' | 'center' | 'right' {
  const left = delimiter.startsWith(':');
  const right = delimiter.endsWith(':');
  if (left && right) return 'center';
  return right ? 'right' : 'left';
}

function parseQuestionContent(text: string): QuestionContentBlock[] {
  const lines = text.split(/\r?\n/);
  const blocks: QuestionContentBlock[] = [];
  let textLines: string[] = [];
  const flushText = () => {
    if (textLines.length) {
      blocks.push({ type: 'text', content: textLines.join('\n') });
      textLines = [];
    }
  };

  for (let index = 0; index < lines.length;) {
    const headers = splitTableRow(lines[index]);
    const delimiters = lines[index + 1] ? splitTableRow(lines[index + 1]) : [];
    const isTableHeader = lines[index].includes('|')
      && headers.length >= 2
      && delimiters.length === headers.length
      && delimiters.every((cell) => /^:?-{3,}:?$/.test(cell));

    if (!isTableHeader) {
      textLines.push(lines[index]);
      index += 1;
      continue;
    }

    flushText();
    const rows: string[][] = [];
    index += 2;
    while (index < lines.length && lines[index].includes('|')) {
      const row = splitTableRow(lines[index]);
      if (row.length !== headers.length) break;
      rows.push(row);
      index += 1;
    }
    blocks.push({
      type: 'table',
      headers,
      alignments: delimiters.map(tableAlignment),
      rows,
    });
  }

  flushText();
  return blocks;
}

export interface QuestionContentProps {
  text: string;
  className?: string;
}

export const QuestionContent: React.FC<QuestionContentProps> = ({ text, className }) => {
  const blocks = useMemo(() => parseQuestionContent(text), [text]);
  const rootClassName = ['question-content', className].filter(Boolean).join(' ');

  return (
    <div className={rootClassName}>
      {blocks.map((block, index) => {
        if (block.type === 'text') {
          return (
            <div className="question-content__text" key={`text-${index}`}>
              <MathText text={block.content} />
            </div>
          );
        }

        return (
          <div
            className="question-content__table-wrap"
            key={`table-${index}`}
            role="region"
            aria-label="Question data table"
            tabIndex={0}
          >
            <table className="question-content__table">
              <thead>
                <tr>
                  {block.headers.map((header, cellIndex) => (
                    <th
                      key={cellIndex}
                      scope="col"
                      style={{ textAlign: block.alignments[cellIndex] }}
                    >
                      <MathText text={header} />
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {block.rows.map((row, rowIndex) => (
                  <tr key={rowIndex}>
                    {row.map((cell, cellIndex) => (
                      <td
                        key={cellIndex}
                        style={{ textAlign: block.alignments[cellIndex] }}
                      >
                        <MathText text={cell} />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      })}
    </div>
  );
};
