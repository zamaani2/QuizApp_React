import type katexType from 'katex';

export interface MathSegment {
  type: 'text' | 'inline' | 'display';
  content: string;
}

const ALLOWED_TAGS = new Set([
  'span',
  'div',
  'math',
  'semantics',
  'mrow',
  'mi',
  'mo',
  'mn',
  'msup',
  'msub',
  'msubsup',
  'mfrac',
  'msqrt',
  'mroot',
  'mtable',
  'mtr',
  'mtd',
  'mtext',
  'mspace',
  'mover',
  'munder',
  'munderover',
  'mpadded',
  'mphantom',
  'mstyle',
  'menclose',
  'annotation',
  'svg',
  'path',
  'line',
  'rect',
  'g',
]);

const ALLOWED_ATTRS = new Set([
  'class',
  'style',
  'aria-hidden',
  'role',
  'xmlns',
  'encoding',
  'mathvariant',
  'stretchy',
  'symmetric',
  'maxsize',
  'minsize',
  'lspace',
  'rspace',
  'fence',
  'separator',
  'accent',
  'accentunder',
  'displaystyle',
  'scriptlevel',
  'columnalign',
  'rowalign',
  'columnspacing',
  'rowspacing',
  'width',
  'height',
  'viewbox',
  'preserveaspectratio',
  'd',
  'x',
  'y',
  'x1',
  'x2',
  'y1',
  'y2',
  'rx',
  'ry',
  'fill',
  'stroke',
  'stroke-width',
  'transform',
]);

const UNSAFE_STYLE_RE = /url\s*\(|expression\s*\(|javascript:|@import|-moz-binding|behavior\s*:/i;

let katexPromise: Promise<typeof katexType> | null = null;
let cachedKatex: typeof katexType | null = null;

export function getCachedKatex(): typeof katexType | null {
  return cachedKatex;
}

export function loadKatex(): Promise<typeof katexType> {
  if (cachedKatex) return Promise.resolve(cachedKatex);
  if (!katexPromise) {
    katexPromise = Promise.all([
      import('katex'),
      import('katex/dist/katex.min.css'),
    ]).then(([mod]) => {
      const katex = (mod.default ?? mod) as typeof katexType;
      cachedKatex = katex;
      return katex;
    });
  }
  return katexPromise;
}

function isEscaped(text: string, index: number): boolean {
  let backslashes = 0;
  for (let i = index - 1; i >= 0 && text[i] === '\\'; i -= 1) {
    backslashes += 1;
  }
  return backslashes % 2 === 1;
}

export function tokenizeMathText(text: string): MathSegment[] {
  if (!text) return [];
  const segments: MathSegment[] = [];
  let textBuffer = '';
  let i = 0;

  const flushText = () => {
    if (textBuffer) {
      segments.push({ type: 'text', content: textBuffer });
      textBuffer = '';
    }
  };

  while (i < text.length) {
    // Handle escaped dollar signs outside math mode.
    if (text[i] === '\\' && text[i + 1] === '$') {
      textBuffer += '$';
      i += 2;
      continue;
    }

    if (text[i] === '$' && !isEscaped(text, i)) {
      // Display math: $$...$$
      if (text[i + 1] === '$') {
        let closeIdx = -1;
        let searchFrom = i + 2;
        while (searchFrom < text.length - 1) {
          const candidate = text.indexOf('$$', searchFrom);
          if (candidate === -1) break;
          if (!isEscaped(text, candidate)) {
            closeIdx = candidate;
            break;
          }
          searchFrom = candidate + 2;
        }
        if (closeIdx !== -1) {
          const content = text.slice(i + 2, closeIdx).trim();
          if (content) {
            flushText();
            segments.push({ type: 'display', content });
            i = closeIdx + 2;
            continue;
          }
        }
        textBuffer += '$$';
        i += 2;
        continue;
      }

      // Inline math: $...$ on the same line.
      let closeIdx = -1;
      let searchFrom = i + 1;
      while (searchFrom < text.length) {
        const ch = text[searchFrom];
        if (ch === '\n' || ch === '\r') break;
        if (ch === '$' && text[searchFrom + 1] !== '$' && !isEscaped(text, searchFrom)) {
          const after = text[searchFrom + 1];
          // Avoid treating currency pairs like "$5 and $10" as math.
          if (!after || !/[0-9]/.test(after)) {
            closeIdx = searchFrom;
            break;
          }
        }
        searchFrom += 1;
      }
      if (closeIdx !== -1) {
        const content = text.slice(i + 1, closeIdx).trim();
        if (content) {
          flushText();
          segments.push({ type: 'inline', content });
          i = closeIdx + 1;
          continue;
        }
      }
    }

    textBuffer += text[i];
    i += 1;
  }

  flushText();
  return segments;
}

export function containsMath(text: string | null | undefined): boolean {
  if (!text || !text.includes('$')) return false;
  return tokenizeMathText(text).some((segment) => segment.type !== 'text');
}

function sanitizeElementTree(root: Element): void {
  const children = Array.from(root.children);
  for (const child of children) {
    const tag = child.tagName.toLowerCase();
    if (!ALLOWED_TAGS.has(tag)) {
      child.remove();
      continue;
    }

    for (const attr of Array.from(child.attributes)) {
      const name = attr.name.toLowerCase();
      if (name.startsWith('on') || !ALLOWED_ATTRS.has(name)) {
        child.removeAttribute(attr.name);
        continue;
      }
      if (name === 'style' && UNSAFE_STYLE_RE.test(attr.value)) {
        child.removeAttribute(attr.name);
      }
    }

    sanitizeElementTree(child);
  }
}

export function sanitizeKatexHtml(html: string): string {
  if (!html) return '';
  if (typeof DOMParser === 'undefined') {
    return html.replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '');
  }
  const parsed = new DOMParser().parseFromString(html, 'text/html');
  sanitizeElementTree(parsed.body);
  return parsed.body.innerHTML;
}

export function renderKatexToSafeHtml(
  katex: typeof katexType,
  latex: string,
  displayMode: boolean,
): string {
  const rawHtml = katex.renderToString(latex, {
    displayMode,
    throwOnError: false,
    strict: 'ignore',
    trust: false,
    maxSize: 500,
    maxExpand: 1000,
    output: 'htmlAndMathml',
  });
  return sanitizeKatexHtml(rawHtml);
}

export function formatMathForPreview(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  // If user already typed LaTeX commands, pass through directly.
  let expr = trimmed;
  if (!expr.includes('\\')) {
    expr = expr
      .replace(/\bsqrt\s*\(([^()]+)\)/g, '\\sqrt{$1}')
      .replace(/\bcbrt\s*\(([^()]+)\)/g, '\\sqrt[3]{$1}')
      .replace(/\bpi\b/g, '\\pi')
      .replace(/\btheta\b/g, '\\theta')
      .replace(/\balpha\b/g, '\\alpha')
      .replace(/\bbeta\b/g, '\\beta')
      .replace(/\bgamma\b/g, '\\gamma')
      .replace(/\*/g, ' \\cdot ');
  }
  return `$${expr}$`;
}
