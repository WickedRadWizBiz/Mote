/** The outline of a picture's subject, for text that follows it. */

import { Outline, STEP } from './pageFlow';

const SOLID = 32; // Fainter pixels, such as a soft shadow, do not push the text away

/**
 * Reads the outline from the transparency of a small copy of the frame. The space around it is the same
 * in every direction, so it is round at the corners.
 */
export function outlineFromAlpha(alpha: ArrayLike<number>, w: number, h: number, size: { width: number; height: number }, pad: number): Outline {
  const spans = Array.from({ length: h }, (_, y): [number, number] | null => {
    let [first, last] = [-1, -1];
    for (let x = 0; x < w; x++) {
      if (alpha[y * w + x] <= SOLID) continue;
      if (first < 0) first = x;
      last = x;
    }
    return first < 0 ? null : [(first * size.width) / w, ((last + 1) * size.width) / w];
  });
  const rowHeight = size.height / h;

  return Array.from({ length: Math.ceil((size.height + 2 * pad) / STEP) }, (_, i) => {
    const [top, bottom] = [i * STEP - pad, (i + 1) * STEP - pad];
    let [left, right] = [Infinity, -Infinity];
    spans.forEach((span, y) => {
      const away = Math.max(0, y * rowHeight - bottom, top - (y + 1) * rowHeight);
      if (!span || away >= pad) return;
      const reach = Math.sqrt(pad * pad - away * away);
      left = Math.min(left, span[0] - reach);
      right = Math.max(right, span[1] + reach);
    });
    return right > left ? [left, right] : null;
  });
}
