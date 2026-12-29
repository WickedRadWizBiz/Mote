import { useEffect, useState } from 'react';
import { Size, turnedSize } from '../utils/angles';
import { outlineFromAlpha } from '../utils/outline';
import { Outline, WRAP_PAD } from '../utils/pageFlow';
import { Picture } from '../utils/pictures';

const SAMPLE = 128; // Width of the copy that is read, px

interface Framed {
  picture: Picture;
  src: string | null | undefined;
  width: number;
  height: number;
}

const outlines = new Map<string, Outline | null>(); // null: this picture can't be read

const keyOf = ({ picture: p, src, width, height }: Framed) =>
  [p.shape ?? src, p.fit, p.crop.x, p.crop.y, p.zoom, p.round, p.line, p.turn, p.tilt, Math.round(width), Math.round(height)].join('|');

/** Draws what is seen inside the frame: the picture as it is cropped, in its corners, or the shape. A turned frame stands in its straight box. */
function drawFrame(context: CanvasRenderingContext2D, { picture, width, height }: Framed, image: HTMLImageElement | null): void {
  const around = turnedSize({ width, height }, picture.turn);
  const scale = context.canvas.width / around.width;
  context.scale(scale, scale);
  turnAbout(context, picture.turn, around, { width, height });
  context.beginPath();
  if (picture.round === 'full') context.ellipse(width / 2, height / 2, width / 2, height / 2, 0, 0, 2 * Math.PI);
  else context.roundRect(0, 0, width, height, picture.round);
  context.clip();
  if (picture.shape === 'line') {
    const [w, h] = width >= height ? [width, picture.line] : [picture.line, height];
    context.fillRect((width - w) / 2, (height - h) / 2, w, h);
  } else if (!image) {
    context.fillRect(0, 0, width, height);
  } else {
    // As on the page, a tilted picture fills the box that covers its frame
    const box = picture.fit === 'contain' ? { width, height } : turnedSize({ width, height }, picture.tilt);
    turnAbout(context, picture.tilt, { width, height }, box);
    const fits = [box.width / image.naturalWidth, box.height / image.naturalHeight];
    const size = (picture.fit === 'contain' ? Math.min(...fits) : Math.max(...fits)) * picture.zoom;
    const [w, h] = [image.naturalWidth * size, image.naturalHeight * size];
    context.drawImage(image, ((box.width - w) * picture.crop.x) / 100, ((box.height - h) * picture.crop.y) / 100, w, h);
  }
}

/** Goes on in the corner of a turned box that has the same middle as the one before. */
function turnAbout(context: CanvasRenderingContext2D, degrees: number, from: Size, to: Size): void {
  if (!degrees) return;
  context.translate(from.width / 2, from.height / 2);
  context.rotate((degrees * Math.PI) / 180);
  context.translate(-to.width / 2, -to.height / 2);
}

async function readOutline(framed: Framed): Promise<Outline> {
  const { picture, src, width, height } = framed;
  let image: HTMLImageElement | null = null;
  if (!picture.shape) {
    image = new Image();
    image.crossOrigin = 'anonymous'; // Without permission from its address a picture can't be read
    image.src = src!;
    await image.decode();
  }
  const canvas = document.createElement('canvas');
  const around = turnedSize({ width, height }, picture.turn);
  canvas.width = SAMPLE;
  canvas.height = Math.max(1, Math.round((SAMPLE * around.height) / around.width));
  const context = canvas.getContext('2d', { willReadFrequently: true })!;
  drawFrame(context, framed, image);
  const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
  const alpha = Uint8Array.from({ length: canvas.width * canvas.height }, (_, i) => data[i * 4 + 3]);
  return outlineFromAlpha(alpha, canvas.width, canvas.height, around, WRAP_PAD);
}

/** The outlines of pictures that text follows. One that is not known yet, or can't be read, counts as its frame. */
export function useOutlines(framed: Framed[]): (framed: Framed) => Outline | undefined {
  const [, setRead] = useState(0);
  const keys = framed.map(keyOf).join('\n');

  useEffect(() => {
    let isOpen = true;
    for (const item of framed) {
      const key = keyOf(item);
      if (outlines.has(key) || (!item.picture.shape && !item.src)) continue;
      readOutline(item)
        .catch(() => null)
        .then((outline) => {
          outlines.set(key, outline);
          if (isOpen) setRead((count) => count + 1);
        });
    }
    return () => {
      isOpen = false;
    };
  }, [keys]);

  return (item) => outlines.get(keyOf(item)) ?? undefined;
}
