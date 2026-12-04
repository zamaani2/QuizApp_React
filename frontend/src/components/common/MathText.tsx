import React, { useEffect, useMemo, useState } from 'react';
import type katexType from 'katex';
import {
  containsMath,
  getCachedKatex,
  loadKatex,
  renderKatexToSafeHtml,
  tokenizeMathText,
} from '../../utils/mathRender';

export interface MathTextProps {
  text: string;
  className?: string;
}

export const MathText: React.FC<MathTextProps> = ({ text, className }) => {
  const hasMath = useMemo(() => containsMath(text), [text]);
  const [katex, setKatex] = useState<typeof katexType | null>(() =>
    hasMath ? getCachedKatex() : null
  );

  useEffect(() => {
    if (!hasMath) return;
    const cached = getCachedKatex();
    if (cached) {
      setKatex(() => cached);
      return;
    }
    let active = true;
    void loadKatex().then((loaded) => {
      if (active) setKatex(() => loaded);
    });
    return () => {
      active = false;
    };
  }, [hasMath]);

  const segments = useMemo(() => {
    if (!hasMath) return null;
    return tokenizeMathText(text);
  }, [hasMath, text]);

  if (!hasMath || !segments) {
    const plain = text.replace(/\\\$/g, '$');
    return className ? <span className={className}>{plain}</span> : <>{plain}</>;
  }

  return (
    <span className={className}>
      {segments.map((segment, index) => {
        if (segment.type === 'text') {
          return <React.Fragment key={index}>{segment.content}</React.Fragment>;
        }
        const isDisplay = segment.type === 'display';
        if (!katex) {
          return (
            <code
              key={index}
              className={isDisplay ? 'math-fallback math-fallback--display' : 'math-fallback'}
            >
              {isDisplay ? `$$${segment.content}$$` : `$${segment.content}$`}
            </code>
          );
        }
        const safeHtml = renderKatexToSafeHtml(katex, segment.content, isDisplay);
        return isDisplay ? (
          <span
            key={index}
            className="math-display"
            data-math-display="true"
            dangerouslySetInnerHTML={{ __html: safeHtml }}
          />
        ) : (
          <span
            key={index}
            className="math-inline"
            data-math-inline="true"
            dangerouslySetInnerHTML={{ __html: safeHtml }}
          />
        );
      })}
    </span>
  );
};
