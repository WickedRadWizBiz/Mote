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
  settled: 4.8,
  wordStart: 4.5,
  wordStagger: 0.16,
  letterFade: 0.7,
  wordFade: 0.75,
  zoomStart: 6.3,
  zoomEnd: 8.2,
  end: 9.1,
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

/** The mote as dust: a soft, irregular fleck seen through a lens with little depth of field */
export interface Dust {
  opacity: number;
  /** Lens blur in px; high while the mote is nearer or farther than the point of focus */
  blur: number;
  /** 0 to 1 while a flat side catches the light */
  glint: number;
  /** Lumps of the fleck around its center, in px, as it is turned right now */
  lumps: { x: number; y: number; size: number; light: number }[];
}

export interface OpeningFrame {
  /** Seconds since the start, for the slow swirl of light in the beam */
  time: number;
  beam: Beam;
  dust: Dust;
  /** The mote as a period: a clean white disc */
  dot: Point & {
    radius: number;
    opacity: number;
    /** 1 while it gathers out of the dust as a faint blur, 0 once it is crisp */
    softness: number;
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

/** Half-width of the beam in radians: a firm edge above, a soft one below */
const BEAM_SPREAD = { above: 0.135, below: 0.19 };

/** Brightness across the beam, from 1 in the middle to 0 in the dark on either side */
export function beamIntensity(angleFromMiddle: number): number {
  const spread = angleFromMiddle < 0 ? BEAM_SPREAD.above : BEAM_SPREAD.below;
  return Math.exp(-Math.pow(angleFromMiddle / spread, 2));
}

/** Faint streaks where the air in the beam is thicker or thinner, drifting slowly */
export function beamStreak(angleFromMiddle: number, time: number): number {
  const a = angleFromMiddle;
  // The whole shaft also breathes a little, as thicker and thinner air passes through it
  return (
    1 +
    0.07 * Math.sin(time * 1.9 + 0.4) +
    0.05 * Math.sin(time * 3.1 + a * 9) +
    0.17 * Math.sin(a * 43 - time * 1.44 + 5.75) * (0.7 + 0.5 * Math.sin(a * 17 - time * 1.5 + 3.34)) +
    0.08 * Math.sin(a * 97 - time * 2.8 + 4.78)
  );
}

/** A shaft of light from the top left, aimed so the mote comes to rest in the middle of it */
function beamLayout(target: Point, width: number, height: number): Omit<Beam, 'opacity'> {
  const source = { x: -width * 0.12, y: -height * 0.12 };
  return {
    source,
    angle: Math.atan2(target.y - source.y, target.x - source.x),
    reach: Math.hypot(target.x - source.x, target.y - source.y) * 2.4,
  };
}

/** When the air around the mote starts to go still */
const CALM_START = 3.1;

/**
 * Velocity of the mote in px/s: room air as overlapping eddies, from room-sized to tiny, plus a slight
 * sink. The mote is never steered to its mark; the air carrying it dies away and it stops.
 * The phases were picked by search for a path that sinks slowly through uneven wanders,
 * lifts a little, and has no corners or loops.
 */
function airVelocity(t: number): Point {
  const still = clamp01((t - CALM_START) / (OPENING.settled - CALM_START));
  const calm = Math.pow(1 - still, 1.3) * (0.5 + 0.5 * smooth(clamp01(t / 0.6)));
  // The smallest eddies die first; what is left is a faint waver as the mote comes to rest
  const ripple = 1 - smooth(clamp01((t - 3) / 1.4));
  const waver = smooth(clamp01((t - 3.2) / 0.6)) * Math.pow(1 - still, 0.7);
  const wave = (rate: number, phase: number) => Math.sin(rate * t + phase);
  return {
    x:
      calm * (9 * wave(0.97, 3.47) + 7 * wave(2.3, 3.05)) +
      calm * ripple * (4 * wave(4.7, 2.29) + 3 * wave(8.3, 4.72) + 1.6 * wave(13.7, 5.57)) +
      waver * 4 * wave(5.3, 0.34),
    y:
      calm * (3.5 + 9 * wave(1.19, 4.64) + 6 * wave(2.7, 3.39)) +
      calm * ripple * (4 * wave(5.5, 3.97) + 3 * wave(9.7, 1.84) + 1.6 * wave(15.1, 3.79)) +
      waver * 3.5 * wave(4.3, 1.47),
  };
}

const AIR_STEP = 1 / 120;

/** Positions along the mote's path, by adding up its velocity in small steps */
const AIR_PATH: Point[] = (() => {
  const steps = Math.ceil(OPENING.settled / AIR_STEP) + 1;
  const path = [{ x: 0, y: 0 }];
  for (let i = 0; i < steps; i++) {
    const v = airVelocity((i + 0.5) * AIR_STEP);
    path.push({ x: path[i].x + v.x * AIR_STEP, y: path[i].y + v.y * AIR_STEP });
  }
  return path;
})();

/** Where the mote is at `t`, relative to where it comes to rest */
function airOffset(t: number): Point {
  const at = Math.min(t, OPENING.settled) / AIR_STEP;
  const i = Math.floor(at);
  const end = AIR_PATH[Math.round(OPENING.settled / AIR_STEP)];
  return {
    x: lerp(AIR_PATH[i].x, AIR_PATH[i + 1].x, at - i) - end.x,
    y: lerp(AIR_PATH[i].y, AIR_PATH[i + 1].y, at - i) - end.y,
  };
}

/** When the fleck starts to round into the period */
const GATHER_START = 3.85;

/** When it starts to come into sharp focus */
const CRISP_START = 4.15;

/** A rigid scrap of fibre, bent and thicker toward one end, as lumps close enough to join up */
const FLECK = Array.from({ length: 10 }, (_, i) => {
  const along = i / 9;
  return {
    x: -2.5 + 4.9 * along,
    y: 1.5 * Math.sin(along * 2.6 + 0.2) - 0.95 + (i === 6 ? 0.5 : 0),
    z: 0.9 * Math.cos(along * 4) + (i === 7 ? -0.5 : 0),
    light: 1.15 - 0.6 * along,
    size: 0.42 + 0.6 * Math.exp(-Math.pow((along - 0.66) / 0.26, 2)),
  };
});

/** Moments when a flat side of the fleck catches the light: when, for how long, how strongly */
const GLINTS = [
  { at: 1.17, width: 0.05, strength: 0.28 },
  { at: 1.93, width: 0.09, strength: 1 },
  { at: 2.24, width: 0.025, strength: 0.4 },
  { at: 3.31, width: 0.07, strength: 0.35 },
  { at: 4.12, width: 0.16, strength: 0.75 },
];

function glintAt(t: number): number {
  // Quick to flash, slower to fade
  return GLINTS.reduce((sum, g) => {
    const from = (t - g.at) / g.width;
    return sum + g.strength * (from < 0 ? Math.exp(-from * from * 5) : Math.exp(-from * 1.3));
  }, 0);
}

/** Small, uneven changes in brightness as the fleck turns, around 1 */
function shimmer(t: number): number {
  return 1 + 0.08 * Math.sin(8.3 * t + 1) + 0.06 * Math.sin(13.1 * t + 2.4) + 0.05 * Math.sin(4.7 * t);
}

const spinAt = (t: number) =>
  0.75 * t + 0.45 * Math.sin(1.7 * t + 0.5) + 0.12 * Math.sin(4.1 * t) + 1.35 * smooth(clamp01((t - 1.95) / 0.45));

/** The fleck as it is turned at `t`: a rigid body rocking and turning, so its outline only foreshortens */
function tumble(t: number) {
  const spin = spinAt(t);
  const rocking = 0.85 * Math.sin(1.35 * t + 2) + 0.2 * Math.sin(3.3 * t);
  // It turns partly end-on as it comes to rest, so it already looks rounder
  const yaw = lerp(rocking, 1.25, smooth(clamp01((t - 3.1) / 0.9)));
  const pitch = 0.6 * t + 0.4 * Math.sin(1.1 * t);
  return FLECK.map((l) => {
    const y1 = l.y * Math.cos(pitch) - l.z * Math.sin(pitch);
    const z1 = l.y * Math.sin(pitch) + l.z * Math.cos(pitch);
    const x2 = l.x * Math.cos(yaw) + z1 * Math.sin(yaw);
    return {
      x: x2 * Math.cos(spin) - y1 * Math.sin(spin),
      y: x2 * Math.sin(spin) + y1 * Math.cos(spin),
      size: l.size,
      light: l.light,
    };
  });
}

/**
 * Where each lump goes as the fleck rounds into the period, as an angle on a small ring.
 * Lumps keep their order around the fleck, so none crosses the middle on the way.
 */
const GATHER_ANGLES: number[] = (() => {
  const angles = tumble(GATHER_START).map((l) => Math.atan2(l.y, l.x));
  const order = angles.map((_, i) => i).sort((a, b) => angles[a] - angles[b]);
  const slot = (Math.PI * 2) / order.length;
  const turn = order.reduce((sum, lump, place) => sum + angles[lump] - place * slot, 0) / order.length;
  return angles.map((_, i) => order.indexOf(i) * slot + turn);
})();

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
      time: t,
      beam: { ...beam, opacity: 0 },
      dust: { opacity: 0, blur: 0, glint: 0, lumps: [] },
      dot: { ...home, radius, opacity, softness: 0 },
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

  const offset = airOffset(t);
  const drift = { x: home.x + offset.x, y: home.y + offset.y };

  // Dust is only as bright as the light falling on it, streaks and all
  const off = Math.atan2(drift.y - beam.source.y, drift.x - beam.source.x) - beam.angle;
  const lit = beamIntensity(off) * (1 + 1.4 * (beamStreak(off, t) - 1));
  const glint = Math.min(1, glintAt(t));

  // The fleck itself gathers into a round period: its lumps spread evenly, fill in and brighten
  const gather = smooth(clamp01((t - GATHER_START) / 0.75));
  const turned = spinAt(t) - spinAt(GATHER_START);
  const crisp = smooth(clamp01((t - CRISP_START) / (OPENING.settled - CRISP_START)));
  const lumps = tumble(t).map((l, i) => {
    const ring = radius * 0.4;
    const angle = GATHER_ANGLES[i] + turned;
    return {
      x: lerp(l.x, ring * Math.cos(angle), gather),
      y: lerp(l.y, ring * Math.sin(angle), gather),
      size: lerp(l.size, radius * 0.46, gather),
      light: lerp(l.light, 0.6 + 0.4 * crisp, gather),
    };
  });

  // Zooming at an even rate means growing by a constant factor, hence the exponent
  const z = clamp01((t - OPENING.zoomStart) / (OPENING.zoomEnd - OPENING.zoomStart));
  const approach = Math.pow(z, 1.7);
  const reach = (Math.hypot(width, height) / 2) * 1.04;
  const zoom = Math.pow(reach / radius, approach);
  const gap = Math.pow(zoom, 1 + SPREAD);
  // The word came in letter by letter; it leaves all at once, while it is still in view
  const wordLeft = 1 - smooth(clamp01((t - OPENING.zoomStart) / OPENING.wordFade));
  const pan = smooth(z);
  const x = lerp(drift.x, width / 2, pan);
  const y = lerp(drift.y, height / 2, pan);

  return {
    time: t,
    beam: {
      ...beam,
      opacity:
        smooth(clamp01(t / 1.1)) *
        (1 - smooth(clamp01((t - OPENING.wordStart) / (OPENING.zoomStart - OPENING.wordStart)))),
    },
    dust: {
      opacity:
        smooth(clamp01(t / 1.1)) *
        lerp(lerp(lit, 1, gather) * shimmer(t) * (0.56 + 0.44 * glint), 1, crisp) *
        (1 - smooth(clamp01((t - OPENING.settled) / 0.25))),
      blur: lerp(1.05 + 3.8 * Math.pow(1 - smooth(clamp01(t / 2)), 1.5) + 0.2 * Math.sin(1.7 * t + 1), 0.95, gather),
      glint,
      lumps,
    },
    dot: { x, y, radius: radius * zoom, opacity: crisp, softness: 1 - crisp },
    letters: OPENING_GLYPHS.map((g, i) => ({
      x: x + g.center.x * em * gap,
      y: y + g.center.y * em * gap,
      scale: (em / 1000) * zoom,
      opacity:
        smooth(clamp01((t - OPENING.wordStart - i * OPENING.wordStagger) / OPENING.letterFade)) * wordLeft,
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
