import { bandsForColumn, columnBox } from '../utils/pageFlow';

let answer: boolean | null = null;

/**
 * Whether this browser lays out fixed pages: it sets a tiny hidden page with a picture in it and looks
 * at where the lines went. Notes stay on the scrolling page when it fails.
 */
export function supportsFlow(): boolean {
  answer ??= tryFlow();
  return answer;
}

function tryFlow(): boolean {
  const flow = document.createElement('div');
  const { width } = columnBox(0, '2');
  flow.style.cssText = `position:absolute;visibility:hidden;left:0;top:0;width:${2 * width}px;height:696px;columns:2;column-gap:0;column-fill:auto;font:16px/24px serif`;
  // Leaves the left side of the first column open, and closes the top of the second
  const picture = { page: 0, rect: { x: 150, y: 48, width: 342, height: 144 }, wrap: 'box' as const };
  for (const column of [0, 1]) {
    for (const band of bandsForColumn(column, '2', [picture])) {
      for (const side of ['left', 'right'] as const) {
        const spacer = document.createElement('div');
        spacer.style.cssText = `float:${side};clear:${side};height:${band.height}px;width:${band[side]}px`;
        flow.append(spacer);
      }
    }
  }
  const text = document.createElement('p');
  text.style.cssText = 'margin:0;font-size:16px;line-height:24px';
  text.textContent = 'mm m '.repeat(150);
  flow.append(text);
  document.body.append(flow);
  try {
    const box = flow.getBoundingClientRect();
    const range = document.createRange();
    range.selectNodeContents(text);
    const lines = [...range.getClientRects()].filter((line) => line.width > 1);
    const columns = lines.map((line) => (line.left - box.left < width - 1 ? 0 : 1));
    const isFree = lines.every((line, i) => {
      const [left, right, top] = [line.left - box.left, line.right - box.left, line.top - box.top];
      const isBeside = top < 144;
      return columns[i] === 0 ? left > 34 && right < (isBeside ? 140 : 258) : !isBeside && left > width + 7 && right < 2 * width - 33;
    });
    return isFree && columns.includes(0) && columns.includes(1);
  } finally {
    flow.remove();
  }
}
