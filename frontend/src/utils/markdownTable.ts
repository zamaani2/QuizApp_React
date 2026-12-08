export const MARKDOWN_TABLE_TEMPLATE = [
  '| Product | Quantity | Unit Price |',
  '| --- | ---: | ---: |',
  '| Notebooks | 50 | 2.50 |',
  '| Pens | 100 | 0.75 |',
].join('\n');

export function insertMarkdownTable(
  value: string,
  selectionStart: number,
  selectionEnd: number
): { text: string; cursor: number } {
  const leadingNewline = selectionStart > 0 && value[selectionStart - 1] !== '\n' ? '\n' : '';
  const trailingNewline = selectionEnd < value.length && value[selectionEnd] !== '\n' ? '\n' : '';
  const insertedText = `${leadingNewline}${MARKDOWN_TABLE_TEMPLATE}${trailingNewline}`;

  return {
    text: `${value.slice(0, selectionStart)}${insertedText}${value.slice(selectionEnd)}`,
    cursor: selectionStart + insertedText.length,
  };
}
