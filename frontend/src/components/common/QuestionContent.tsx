import React from 'react';
import ReactMarkdown, { type Components } from 'react-markdown';
import remarkBreaks from 'remark-breaks';
import remarkGfm from 'remark-gfm';
import { MathText } from './MathText';
import './QuestionContent.css';

function renderMathNodes(children: React.ReactNode): React.ReactNode {
  return React.Children.map(children, (child) => {
    if (typeof child === 'string') return <MathText text={child} />;
    if (!React.isValidElement<{ children?: React.ReactNode }>(child)) return child;
    if (child.type === 'code' || child.type === 'pre') return child;
    return React.cloneElement(child, {
      children: renderMathNodes(child.props.children),
    });
  });
}

const markdownComponents: Components = {
  p: ({ children }) => (
    <p className="question-content__paragraph">{renderMathNodes(children)}</p>
  ),
  h1: ({ children }) => <h1 className="question-content__heading">{renderMathNodes(children)}</h1>,
  h2: ({ children }) => <h2 className="question-content__heading">{renderMathNodes(children)}</h2>,
  h3: ({ children }) => <h3 className="question-content__heading">{renderMathNodes(children)}</h3>,
  h4: ({ children }) => <h4 className="question-content__heading">{renderMathNodes(children)}</h4>,
  h5: ({ children }) => <h5 className="question-content__heading">{renderMathNodes(children)}</h5>,
  h6: ({ children }) => <h6 className="question-content__heading">{renderMathNodes(children)}</h6>,
  ul: ({ children }) => <ul className="question-content__list">{renderMathNodes(children)}</ul>,
  ol: ({ children }) => <ol className="question-content__list">{renderMathNodes(children)}</ol>,
  blockquote: ({ children }) => (
    <blockquote className="question-content__quote">{renderMathNodes(children)}</blockquote>
  ),
  pre: ({ children }) => (
    <pre className="question-content__code-block">{children}</pre>
  ),
  table: ({ children }) => (
    <div
      className="question-content__table-wrap"
      role="region"
      aria-label="Question data table"
      tabIndex={0}
    >
      <table className="question-content__table">{renderMathNodes(children)}</table>
    </div>
  ),
};

const compactBlock = ({ children }: { children?: React.ReactNode }) => (
  <span className="question-content__compact-block">{renderMathNodes(children)} </span>
);

const compactMarkdownComponents: Components = {
  p: compactBlock,
  h1: compactBlock,
  h2: compactBlock,
  h3: compactBlock,
  h4: compactBlock,
  h5: compactBlock,
  h6: compactBlock,
  ul: compactBlock,
  ol: compactBlock,
  li: ({ children }) => (
    <span className="question-content__compact-list-item">• {renderMathNodes(children)} </span>
  ),
  blockquote: compactBlock,
  pre: compactBlock,
  hr: () => <span aria-hidden="true"> · </span>,
  table: compactBlock,
  thead: compactBlock,
  tbody: compactBlock,
  tr: compactBlock,
  th: ({ children }) => (
    <span className="question-content__compact-cell">{renderMathNodes(children)} | </span>
  ),
  td: ({ children }) => (
    <span className="question-content__compact-cell">{renderMathNodes(children)} | </span>
  ),
};

export interface QuestionContentProps {
  text: string;
  className?: string;
  compact?: boolean;
}

export const QuestionContent: React.FC<QuestionContentProps> = ({ text, className, compact = false }) => {
  const rootClassName = ['question-content', className].filter(Boolean).join(' ');
  const Container = compact ? 'span' : 'div';

  return (
    <Container className={rootClassName}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkBreaks]}
        components={compact ? compactMarkdownComponents : markdownComponents}
      >
        {text}
      </ReactMarkdown>
    </Container>
  );
};
