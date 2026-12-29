/** The outline of a picture's subject, for text that follows it. */

import { reachBetween, turnedSize } from './angles';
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
  return growOutline(spans, size.height, pad);
}

/** Puts space around rows of equal height, and reads them in the strips of an outline. */
function growOutline(spans: ([number, number] | null)[], height: number, pad: number): Outline {
  const rowHeight = height / spans.length;
  return Array.from({ length: Math.ceil((height + 2 * pad) / STEP) }, (_, i) => {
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

/** The outline of a turned frame, counted from the straight box around it. */
export function turnedOutline(width: number, height: number, degrees: number, pad: number): Outline {
  const around = turnedSize({ width, height }, degrees);
  const frame = { x: (around.width - width) / 2, y: (around.height - height) / 2, width, height };
  const rows = Math.max(1, Math.ceil(around.height / 2));
  const spans = Array.from({ length: rows }, (_, i) => reachBetween(frame, degrees, (i * around.height) / rows, ((i + 1) * around.height) / rows));
  return growOutline(spans, around.height, pad);
}
