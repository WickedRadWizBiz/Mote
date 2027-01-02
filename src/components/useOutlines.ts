import { useEffect, useState } from 'react';
import { Size, turnedSize } from '../utils/angles';
import { Mask } from '../utils/outline';
import { Picture } from '../utils/pictures';

const SAMPLE = 128; // Width of the copy that is read, px
const LARGEST = 512; // Of the pictures that are kept for it

interface Framed {
  picture: Picture;
  src: string | null | undefined;
  width: number;
  height: number;
}

/** Pictures that are ready to be read, so that nothing has to wait while one turns. null: it can't be read. */
const ready = new Map<string, HTMLCanvasElement | null>();
const masks = new Map<string, Mask>();
const MOST_MASKS = 100;

/** Without the angle of the frame, which does not change what is in it. */
const keyOf = ({ picture: p, src, width, height }: Framed, isRead: boolean) =>
  [p.shape ?? (isRead && src), p.fit, p.crop.x, p.crop.y, p.zoom, p.round, p.line, p.tilt, Math.round(width), Math.round(height)].join('|');

function penFor(width: number, height: number): CanvasRenderingContext2D {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  return canvas.getContext('2d', { willReadFrequently: true })!;
}

/** Draws what is seen inside the straight frame: the picture as it is cropped, in its corners, or the shape. */
function drawFrame(context: CanvasRenderingContext2D, { picture, width, height }: Framed, image: HTMLCanvasElement | null): void {
  const scale = context.canvas.width / width;
  context.scale(scale, scale);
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
    const box: Size = picture.fit === 'contain' ? { width, height } : turnedSize({ width, height }, picture.tilt);
    if (picture.tilt) {
      context.translate(width / 2, height / 2);
      context.rotate((picture.tilt * Math.PI) / 180);
      context.translate(-box.width / 2, -box.height / 2);
    }
    const fits = [box.width / image.width, box.height / image.height];
    const size = (picture.fit === 'contain' ? Math.min(...fits) : Math.max(...fits)) * picture.zoom;
    const [w, h] = [image.width * size, image.height * size];
    context.drawImage(image, ((box.width - w) * picture.crop.x) / 100, ((box.height - h) * picture.crop.y) / 100, w, h);
  }
}

async function readyPicture(src: string): Promise<HTMLCanvasElement> {
  const image = new Image();
  image.crossOrigin = 'anonymous'; // Without permission from its address a picture can't be read
  image.src = src;
  await image.decode();
  const { naturalWidth, naturalHeight } = image;
  const scale = Math.min(1, LARGEST / Math.max(naturalWidth, naturalHeight));
  const pen = penFor(naturalWidth * scale, naturalHeight * scale);
  pen.drawImage(image, 0, 0, pen.canvas.width, pen.canvas.height);
  pen.getImageData(0, 0, 1, 1); // Fails when it can't be read
  return pen.canvas;
}

/** What is solid in a frame. A picture that is not known yet, or can't be read, counts as its frame: undefined, or what is round in it. */
function maskOf(framed: Framed): Mask | undefined {
  const { picture, src, width, height } = framed;
  const image = (!picture.shape && src && ready.get(src)) || null;
  if (!picture.shape && !image && picture.round !== 'full') return undefined;
  const key = keyOf(framed, image !== null);
  const known = masks.get(key);
  if (known) return known;
  const pen = penFor(SAMPLE, (SAMPLE * height) / width);
  const { width: w, height: h } = pen.canvas;
  drawFrame(pen, framed, image);
  const { data } = pen.getImageData(0, 0, w, h);
  const mask = { alpha: Uint8Array.from({ length: w * h }, (_, i) => data[i * 4 + 3]), w, h, size: { width, height } };
  if (masks.size >= MOST_MASKS) masks.clear();
  masks.set(key, mask);
  return mask;
}

/** What is solid in the pictures that text follows. */
export function useOutlines(framed: Framed[]): (framed: Framed) => Mask | undefined {
  const [, setRead] = useState(0);
  const sources = [...new Set(framed.flatMap(({ picture, src }) => (picture.shape || !src ? [] : [src])))].join('\n');

  useEffect(() => {
    let isOpen = true;
    for (const src of sources ? sources.split('\n') : []) {
      if (ready.has(src)) continue;
      readyPicture(src)
        .catch(() => null)
        .then((picture) => {
          ready.set(src, picture);
          if (isOpen) setRead((count) => count + 1);
        });
    }
    return () => {
      isOpen = false;
    };
  }, [sources]);

  return maskOf;
}
