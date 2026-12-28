/**
 * Motion for the opening: a mote of dust drifts into a beam of light, becomes the period in "Mote.",
 * and the view flies into it until it fills the screen as the page.
 * Every frame is a pure function of elapsed time and screen size.
 */

export interface Point {
  x: number;
  y: number;
}

export interface OpeningGlyph {
  path: string;
  /** Center of the letter relative to the center of the period, in em */
  center: Point;
}

/**
 * Outlines of "Mote" in Solway Light, in 1/1000 em with the baseline at y = 0.
 * Drawn as outlines so the word needs no font download and stays sharp at any zoom.
 * Solway: Copyright 2018 The Solway Project Authors, SIL Open Font License 1.1.
 */
const OUTLINES = [
  {
    offset: 0,
    centerX: 430,
    path: 'M767-645L736-645L736-55L767-55Q793-55 793-36L793-19Q793 0 767 0L646 0Q620 0 620-19L620-36Q620-55 646-55L677-55L677-583L456-199Q448-185 432-185L428-185Q412-185 404-199L183-583L183-55L214-55Q240-55 240-36L240-19Q240 0 214 0L93 0Q67 0 67-19L67-36Q67-55 93-55L124-55L124-645L93-645Q67-645 67-664L67-681Q67-700 93-700L163-700Q179-700 187-686L430-264L673-686Q681-700 697-700L767-700Q793-700 793-681L793-664Q793-645 767-645',
  },
  {
    offset: 860,
    centerX: 289,
    path: 'M289 10Q221 10 168-22Q115-55 86-113Q57-171 57-246Q57-323 87-383Q116-443 169-476Q221-510 289-510Q357-510 410-477Q463-445 492-387Q521-329 521-254Q521-177 492-117Q462-57 410-23Q357 10 289 10M289-45Q369-45 415-101Q461-157 461-254Q461-349 416-402Q371-455 289-455Q209-455 163-399Q117-343 117-246Q117-151 162-98Q207-45 289-45',
  },
  {
    offset: 1438,
    centerX: 230,
    path: 'M404-158Q416-158 425-151Q434-145 434-135Q434-124 427-106Q409-58 379-24Q348 10 287 10Q213 10 173-36Q133-83 133-170L133-445L58-445Q27-445 27-472L27-474Q27-488 35-494Q42-500 58-500L133-500L133-594Q133-625 162-625L164-625Q192-625 192-594L192-500L336-500Q352-500 360-494Q367-488 367-474L367-472Q367-445 336-445L192-445L192-184Q192-45 287-45Q313-45 329-55Q345-65 355-82Q365-100 379-134Q385-148 390-153Q395-158 404-158',
  },
  {
    offset: 1907,
    centerX: 278,
    path: 'M497-275Q497-263 495-237L118-237Q123-147 167-96Q211-45 285-45Q337-45 368-62Q398-79 422-123Q429-136 435-141Q441-146 449-146Q460-146 469-138Q478-131 478-121Q478-108 466-88Q435-36 393-13Q350 10 285 10Q218 10 167-23Q115-57 87-117Q58-177 58-255Q58-331 86-389Q114-447 166-478Q217-510 285-510Q384-510 441-447Q497-385 497-275M285-455Q214-455 171-412Q128-370 120-292L437-292Q434-374 397-414Q359-455 285-455',
  },
];

const PERIOD = { x: 2633, y: -46, radius: 56 };
const WORD_INK = { left: 67, right: 2689 };
/** Letters turn about this height, so they part sideways and lift only a little */
const LETTER_CENTER_Y = -255;

/** Letter shapes with their own center moved to the origin, in 1/1000 em */
export const OPENING_GLYPHS: (OpeningGlyph & { pathOrigin: Point })[] = OUTLINES.map((o) => ({
  path: o.path,
  pathOrigin: { x: o.centerX, y: LETTER_CENTER_Y },
  center: {
    x: (o.offset + o.centerX - PERIOD.x) / 1000,
    y: (LETTER_CENTER_Y - PERIOD.y) / 1000,
  },
}));

/** Timeline in seconds */
export const OPENING = {
  settled: 4.2,
  wordStart: 3.9,
  wordStagger: 0.16,
  letterFade: 0.7,
  zoomStart: 5.7,
  zoomEnd: 7.6,
  end: 8.5,
};

/** Calm version for people who ask their device to reduce motion */
export const REDUCED = { fadeIn: 0.6, hold: 1.6, end: 2.4 };

/** How much faster the gaps between letters grow than the letters themselves */
const SPREAD = 0.45;

export interface Beam {
  /** Where the light comes from, off the top left of the screen */
  source: Point;
  /** Direction of the middle of the beam, in radians */
  angle: number;
  /** How far the light carries before it is lost */
  reach: number;
  opacity: number;
}

export interface OpeningFrame {
  beam: Beam;
  dot: Point & {
    radius: number;
    opacity: number;
    /** Glow around the lit mote, gone once it is a period */
    haze: number;
    /** A tumbling fleck shows a narrower side as it turns; 1 is a round period */
    squash: number;
    rotation: number;
  };
  letters: { x: number; y: number; scale: number; opacity: number }[];
  /** 0 while the dot is still a mote, 1 once it fills the screen */
  fill: number;
  /** Opacity of the whole opening over the app */
  veil: number;
  done: boolean;
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (t: number) => t * t * (3 - 2 * t);

function wordLayout(width: number, height: number) {
  const em = Math.max(44, Math.min(64, width * 0.135));
  const inkCenter = (WORD_INK.left + WORD_INK.right) / 2;
  return {
    em,
    radius: (PERIOD.radius / 1000) * em,
    dot: { x: width / 2 + ((PERIOD.x - inkCenter) / 1000) * em, y: height * 0.45 },
  };
}

/** Half-width of the beam, in radians */
const BEAM_SPREAD = 0.17;

/** Brightness across the beam, from 1 in the middle to 0 in the dark on either side */
export function beamIntensity(angleFromMiddle: number): number {
  return Math.exp(-Math.pow(angleFromMiddle / BEAM_SPREAD, 2));
}

/** A shaft of light from the top left, aimed so the mote comes to rest in the middle of it */
function beamLayout(target: Point, width: number, height: number): Omit<Beam, 'opacity'> {
  const source = { x: -width * 0.12, y: -height * 0.12 };
  return {
    source,
    angle: Math.atan2(target.y - source.y, target.x - source.x),
    reach: Math.hypot(target.x - source.x, target.y - source.y) * 1.9,
  };
}

/** Falls from above, crossing the beam, on slow, fading eddies and comes to rest on `target` */
function driftPosition(p: number, target: Point, width: number, height: number): Point {
  const travel = 1 - Math.pow(1 - p, 1.8);
  const eddy = Math.pow(1 - p, 1.25) * smooth(clamp01(p * 4));
  const swayX = Math.min(width * 0.2, 170);
  const swayY = Math.min(height * 0.085, 72);
  return {
    x: lerp(width * 0.5, target.x, travel) + eddy * swayX * (0.35 * Math.sin(p * 23) - Math.sin(p * 9.5)),
    y: lerp(height * 0.14, target.y, travel) + eddy * swayY * (Math.cos(p * 12) + 0.4 * Math.sin(p * 27)),
  };
}

export function openingFrame(
  t: number,
  width: number,
  height: number,
  reducedMotion = false
): OpeningFrame {
  const { em, radius, dot: home } = wordLayout(width, height);
  const beam = beamLayout(home, width, height);

  if (reducedMotion) {
    const opacity = clamp01(t / REDUCED.fadeIn);
    return {
      beam: { ...beam, opacity: 0 },
      dot: { ...home, radius, opacity, haze: 0, squash: 1, rotation: 0 },
      letters: OPENING_GLYPHS.map((g) => ({
        x: home.x + g.center.x * em,
        y: home.y + g.center.y * em,
        scale: em / 1000,
        opacity,
      })),
      fill: 0,
      veil: 1 - clamp01((t - REDUCED.hold) / (REDUCED.end - REDUCED.hold)),
      done: t >= REDUCED.end,
    };
  }

  const p = clamp01(t / OPENING.settled);
  const resting = smooth(p);
  const drift = driftPosition(p, home, width, height);
  // Dust shows only where light falls on it, and glints as it turns
  const lit = beamIntensity(Math.atan2(drift.y - beam.source.y, drift.x - beam.source.x) - beam.angle);
  const turn = Math.sin(t * 3.1 + 0.8 * Math.sin(t * 1.7));
  const glint = 0.8 + 0.2 * turn;

  // Zooming at an even rate means growing by a constant factor, hence the exponent
  const z = clamp01((t - OPENING.zoomStart) / (OPENING.zoomEnd - OPENING.zoomStart));
  const approach = Math.pow(z, 1.7);
  const reach = (Math.hypot(width, height) / 2) * 1.04;
  const zoom = Math.pow(reach / radius, approach);
  const gap = Math.pow(zoom, 1 + SPREAD);
  const pan = smooth(z);
  const x = lerp(drift.x, width / 2, pan);
  const y = lerp(drift.y, height / 2, pan);

  return {
    beam: {
      ...beam,
      opacity:
        smooth(clamp01(t / 1.1)) *
        (1 - smooth(clamp01((t - OPENING.wordStart) / (OPENING.zoomStart - OPENING.wordStart)))),
    },
    dot: {
      x,
      y,
      radius: radius * zoom,
      opacity: smooth(clamp01(t / 1.1)) * lerp((0.06 + 0.94 * lit) * glint, 1, Math.pow(resting, 4)),
      haze: lit * (1 - Math.pow(resting, 4)),
      squash: lerp(0.62 + 0.3 * turn, 1, Math.pow(resting, 4)),
      rotation: (1 - resting) * 7,
    },
    letters: OPENING_GLYPHS.map((g, i) => ({
      x: x + g.center.x * em * gap,
      y: y + g.center.y * em * gap,
      scale: (em / 1000) * zoom,
      opacity: smooth(clamp01((t - OPENING.wordStart - i * OPENING.wordStagger) / OPENING.letterFade)),
    })),
    fill: approach,
    veil: 1 - smooth(clamp01((t - OPENING.zoomEnd) / (OPENING.end - OPENING.zoomEnd))),
    done: t >= OPENING.end,
  };
}

/**
 * Color of the dot. On a light page it stays white all the way in. On a dark page it
 * dims to the page color as it grows, so the screen never flashes white at night.
 */
export function openingDotColor(pageColor: string, fill: number): string {
  const page = [1, 3, 5].map((i) => parseInt(pageColor.slice(i, i + 2), 16));
  const isLightPage = 0.2126 * page[0] + 0.7152 * page[1] + 0.0722 * page[2] > 128;
  if (isLightPage) return 'rgb(255, 255, 255)';
  const amount = smooth(clamp01((fill - 0.35) / 0.65));
  return `rgb(${page.map((c) => Math.round(lerp(255, c, amount))).join(', ')})`;
}
