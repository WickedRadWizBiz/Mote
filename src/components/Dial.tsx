/**
 * The press-and-hold dial. Opens under the thumb, picks by sliding and letting go or by tapping,
 * and changes a value by circling. Near an edge, the part of a circle that faces the page. On text, a first
 * slide straight to the side changes the spacing instead.
 */

import React, { useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { DialShape, HUB_RADIUS, Lanes, dialShape, isInLane, labelAt, pointAt, slideTo, spacingLanes, turnDelta, wedgeAt, wedges } from '../utils/dialGeometry';
import { DialItem, DialMenu } from '../utils/dialMenus';
import { vibrate } from '../utils/haptics';

const ARM_DISTANCE = 16; // The thumb must move this far before a wedge can be picked
const REST_MS = 180;
const DEGREES_PER_STEP = 12;
const GAP = 2.5; // Half the space between two wedges
const RING_GAP = 6;
const MIN_PILL_TOP = 8;
const LABEL_ROOM = 32; // Words stay at least this far from the side of the screen

interface DialProps {
  x: number;
  y: number;
  isHeld: boolean; // The press that opened the dial is still down
  isFromKeyboard: boolean;
  menu: DialMenu;
  onPick: (item: string, option?: string) => void;
  /** Steps since circling began. Returns the value to show. */
  onLive: (item: string, steps: number) => string;
  onLiveEnd: (item: string, steps: number, isDone: boolean) => void;
  /** A drag to the side, in pixels. Returns the value to show. */
  onSpacing: (distance: number) => string;
  onSpacingEnd: (distance: number, isDone: boolean) => void;
  onClose: () => void;
}

interface Press {
  startX: number;
  startY: number;
  x: number;
  y: number;
  turned: number;
  isArmed: boolean;
  isOnHub: boolean; // Pressed in the middle, which is no choice
  isSlide: boolean; // The press that opened the dial: its direction counts, not the place
}

/** One wedge with even gaps on all sides, drawn in a box around the center of the dial. */
function wedgePath({ start, end }: { start: number; end: number }, outer: number): string {
  const inner = HUB_RADIUS + RING_GAP;
  const inset = (radius: number) => (Math.asin(GAP / radius) * 180) / Math.PI;
  const at = (angle: number, radius: number) => {
    const { x, y } = pointAt(angle, radius);
    return `${(x + outer).toFixed(2)} ${(y + outer).toFixed(2)}`;
  };
  const [outerGap, innerGap] = [inset(outer), inset(inner)];
  const large = end - start > 180 ? 1 : 0;
  return [
    `M ${at(start + innerGap, inner)}`,
    `L ${at(start + outerGap, outer)}`,
    `A ${outer} ${outer} 0 ${large} 1 ${at(end - outerGap, outer)}`,
    `L ${at(end - innerGap, inner)}`,
    `A ${inner} ${inner} 0 ${large} 0 ${at(start + innerGap, inner)} Z`,
  ].join(' ');
}

function useShape(x: number, y: number): DialShape {
  return useMemo(() => dialShape(x, y, { width: window.innerWidth, height: window.innerHeight }), [x, y]);
}

export const Dial: React.FC<DialProps> = ({ x, y, isHeld, isFromKeyboard, menu, onPick, onLive, onLiveEnd, onSpacing, onSpacingEnd, onClose }) => {
  const shape = useShape(x, y);
  const [openId, setOpenId] = useState<string | null>(null);
  const [hover, setHover] = useState<number | null>(null);
  const [live, setLive] = useState<{ id: string; steps: number; value: string } | null>(null);
  const [spacing, setSpacing] = useState<string | null>(null);
  const [showsFocus, setShowsFocus] = useState(isFromKeyboard);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const press = useRef<Press | null>(isHeld ? { startX: x, startY: y, x, y, turned: 0, isArmed: false, isOnHub: false, isSlide: true } : null);
  const pressedOutside = useRef(false);
  const rest = useRef<{ timer: number; x: number; y: number } | null>(null);
  const lastPress = useRef(0);

  // Another choice of text starts again with everything it can change
  const [hub, setHub] = useState(menu.hub);
  if (hub !== menu.hub) {
    setHub(menu.hub);
    setOpenId(null);
  }

  const openItem = menu.items.find((item) => item.id === openId) ?? null;
  const items = openItem?.options ?? menu.items;
  const arcs = wedges(shape, items.length);
  const hasLanes = menu.spacing && !openItem;
  const lanesFrom = (startX: number, startY: number) => spacingLanes(shape, items.length, { x: startX, y: startY });

  // ------------------------------------------------------------------------------------- Choosing

  const choose = (item: DialItem) => {
    vibrate(8);
    setHover(null);
    if (openItem) onPick(openItem.id, item.id);
    else if (item.options) setOpenId(item.id);
    else onPick(item.id);
  };

  const goBack = () => {
    if (!openItem) return onClose();
    setHover(null);
    setOpenId(null);
  };

  const chooseHub = () => {
    vibrate(8);
    goBack();
  };

  const step = (id: string, steps: number) => setLive({ id, steps, value: onLive(id, steps) });

  const startLive = useEffectEvent((id: string) => {
    if (!press.current) return;
    press.current.turned = 0;
    vibrate(12);
    step(id, 0);
  });

  const stopRest = () => {
    if (rest.current) clearTimeout(rest.current.timer);
    rest.current = null;
  };

  // --------------------------------------------------------------------------------------- Pointer

  /** Resting on Size or Spacing turns the slide into circling. */
  const waitForRest = (item: DialItem | undefined, atX: number, atY: number) => {
    if (rest.current && Math.hypot(atX - rest.current.x, atY - rest.current.y) < 8) return;
    stopRest();
    if (!item?.live) return;
    rest.current = { x: atX, y: atY, timer: window.setTimeout(() => startLive(item.id), REST_MS) };
  };

  const wedgeOf = ({ isSlide, startX, startY, x: atX, y: atY }: Press) =>
    isSlide ? slideTo(shape, items.length, { x: startX, y: startY }, atX, atY) : wedgeAt(shape, items.length, atX, atY);

  const moveTo = (atX: number, atY: number) => {
    const now = press.current;
    if (!now) return;
    // Directions mean little near the center
    if (Math.hypot(atX - shape.cx, atY - shape.cy) > HUB_RADIUS / 2) now.turned += turnDelta(now, { x: atX, y: atY }, shape);
    [now.x, now.y] = [atX, atY];

    if (live) {
      const steps = Math.trunc(now.turned / DEGREES_PER_STEP);
      if (steps === live.steps) return;
      vibrate(4);
      return step(live.id, steps);
    }
    if (openItem?.live && Math.abs(now.turned) > DEGREES_PER_STEP) return startLive(openItem.id);

    const [dx, dy] = [atX - now.startX, atY - now.startY];
    if (spacing !== null) return setSpacing(onSpacing(dx));
    if (!now.isArmed && Math.hypot(dx, dy) >= ARM_DISTANCE) {
      // Only the first direction counts. After that the thumb may wander over the wedges.
      if (hasLanes && isInLane(lanesFrom(now.startX, now.startY), dx, dy)) {
        vibrate(12);
        stopRest();
        return setSpacing(onSpacing(dx));
      }
      now.isArmed = true;
    }
    const index = now.isArmed ? wedgeOf(now) : null;
    if (index !== hover) {
      if (index !== null) vibrate(4);
      setHover(index);
      stopRest();
    }
    waitForRest(index === null ? undefined : items[index], atX, atY);
  };

  const finishLive = (isDone: boolean) => {
    if (!live) return;
    onLiveEnd(live.id, live.steps, isDone);
    setLive(null);
    setHover(null);
    // Letting go without circling shows the steps instead
    if (live.steps === 0) setOpenId(live.id);
    else if (isDone && !openItem) onClose();
  };

  const release = (isDone: boolean) => {
    const now = press.current;
    const isOutside = pressedOutside.current;
    press.current = null;
    pressedOutside.current = false;
    stopRest();
    if (!now && !isOutside) return;
    lastPress.current = performance.now();
    if (live) return finishLive(isDone);
    if (now && spacing !== null) return onSpacingEnd(now.x - now.startX, isDone);
    if (!isDone) return setHover(null);
    if (!now) return onClose();
    if (now.isOnHub && !now.isArmed) return chooseHub();
    const index = now.isArmed ? wedgeOf(now) : null;
    if (index === null) setHover(null);
    else choose(items[index]);
  };

  const onMove = useEffectEvent((e: PointerEvent) => e.isPrimary && moveTo(e.clientX, e.clientY));
  const onUp = useEffectEvent((e: PointerEvent) => e.isPrimary && release(e.type === 'pointerup'));

  const pressDown = (e: React.PointerEvent) => {
    if (!e.isPrimary || e.button !== 0) return;
    const { clientX, clientY } = e;
    lastPress.current = performance.now();
    const distance = Math.hypot(clientX - shape.cx, clientY - shape.cy);
    const index = distance <= shape.radius + 6 ? wedgeAt(shape, items.length, clientX, clientY) : null;
    const isOnHub = distance < HUB_RADIUS;
    if (index === null && !isOnHub) {
      pressedOutside.current = true;
      return;
    }
    press.current = { startX: clientX, startY: clientY, x: clientX, y: clientY, turned: 0, isArmed: !isOnHub, isOnHub, isSlide: false };
    if (index === null) return;
    setHover(index);
    waitForRest(items[index], clientX, clientY);
  };

  useEffect(() => {
    const move = (e: PointerEvent) => onMove(e);
    const up = (e: PointerEvent) => onUp(e);
    // The touch that taps the dial must not also click what is behind it once the dial is gone
    const root = rootRef.current!;
    const stopClick = (e: TouchEvent) => e.cancelable && e.preventDefault();
    window.addEventListener('pointermove', move, true);
    window.addEventListener('pointerup', up, true);
    window.addEventListener('pointercancel', up, true);
    root.addEventListener('touchstart', stopClick, { passive: false });
    return () => {
      window.removeEventListener('pointermove', move, true);
      window.removeEventListener('pointerup', up, true);
      window.removeEventListener('pointercancel', up, true);
      root.removeEventListener('touchstart', stopClick);
      stopRest();
    };
  }, []);

  // -------------------------------------------------------------------------------------- Keyboard

  // The first choice, or the current one, is ready for the arrow keys on every level
  useLayoutEffect(() => {
    const buttons = [...rootRef.current!.querySelectorAll<HTMLElement>('[data-wedge]')];
    (buttons.find((button) => button.ariaChecked === 'true') ?? buttons[0])?.focus({ preventScroll: true });
  }, [openId]);

  const keyDown = (e: React.KeyboardEvent) => {
    setShowsFocus(true);
    const buttons = [...rootRef.current!.querySelectorAll<HTMLElement>('[data-wedge]')];
    const at = buttons.indexOf(document.activeElement as HTMLElement);
    const direction = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    const isSlider = (e.target as HTMLElement).role === 'slider';

    if (e.key === 'Escape') goBack();
    else if (isSlider && direction) nudge(e.key === 'ArrowRight' || e.key === 'ArrowUp' ? 1 : -1);
    else if (direction) buttons[(Math.max(at, 0) + (at === -1 ? 0 : direction) + buttons.length) % buttons.length].focus();
    else if (e.key === 'Home') buttons[0].focus();
    else if (e.key === 'End') buttons[buttons.length - 1].focus();
    else if (e.key === 'Tab') (at === -1 ? buttons[0] : rootRef.current!.querySelector<HTMLElement>('[data-hub]'))?.focus();
    else return;
    e.preventDefault();
    e.stopPropagation();
  };

  const nudge = (steps: number) => {
    if (!openItem) return;
    onLive(openItem.id, steps);
    onLiveEnd(openItem.id, steps, true);
  };

  /** Clicks from the keyboard or a screen reader. A press by hand was already handled. */
  const click = (action: () => void) => () => {
    if (performance.now() - lastPress.current > 500) action();
  };

  // ------------------------------------------------------------------------------------------ View

  const labelOf = (index: number) => {
    const { x: labelX, y: labelY } = labelAt(shape, items.length, index);
    return { x: Math.min(Math.max(shape.cx + labelX, LABEL_ROOM), window.innerWidth - LABEL_ROOM) - shape.cx, y: labelY };
  };
  const shownItem = hover === null ? openItem : items[hover];
  const liveItem = live ? menu.items.find((item) => item.id === live.id) : null;
  const pill = spacing !== null ? spacing : live && liveItem ? `${liveItem.label} · ${live.value}` : shownItem ? [shownItem.label, shownItem.value].filter(Boolean).join(' · ') : menu.title;
  const pillHalf = Math.min(130, pill.length * 4.5 + 24);
  // Below the finger there is only room when the dial opens upward or around it
  const aboveHub = shape.cy - HUB_RADIUS - 48;
  const pillY = !shape.facing?.startsWith('down') ? Math.max(MIN_PILL_TOP, shape.cy - shape.radius - 48) : aboveHub >= MIN_PILL_TOP ? aboveHub : shape.cy + shape.radius + 10;
  const pillX = Math.min(Math.max(shape.cx, pillHalf), window.innerWidth - pillHalf);

  return (
    <div ref={rootRef} className="dial-root" data-dial data-keys={showsFocus || undefined} onPointerDown={pressDown} onKeyDown={keyDown} onContextMenu={(e) => e.preventDefault()}>
      <div className="dial-pill" role="status" style={{ left: pillX, top: pillY }}>
        {pill}
      </div>
      <div className="dial" data-facing={shape.facing ?? undefined} data-live={live ? '' : undefined} data-spacing={spacing !== null || undefined} style={{ left: shape.cx - shape.radius, top: shape.cy - shape.radius, width: 2 * shape.radius, height: 2 * shape.radius }}>
        <div role="menu" aria-label={openItem ? `${menu.hub}, ${openItem.label}` : menu.hub}>
          {items.map((item, i) => (
            <Wedge
              key={`${openId}/${item.id}`}
              item={item}
              arc={arcs[i]}
              radius={shape.radius}
              label={labelOf(i)}
              isActive={hover === i || live?.id === item.id}
              onClick={click(() => choose(item))}
            />
          ))}
        </div>
        <Hub menu={menu} openItem={openItem} value={live?.value ?? null} lanes={hasLanes ? lanesFrom(x, y) : null} onClick={click(chooseHub)} />
      </div>
    </div>
  );
};

interface WedgeProps {
  item: DialItem;
  arc: { start: number; end: number };
  radius: number;
  label: { x: number; y: number }; // From the middle of the dial
  isActive: boolean;
  onClick: () => void;
}

const Wedge: React.FC<WedgeProps> = ({ item, arc, radius, label, isActive, onClick }) => {
  const isChoice = item.checked !== undefined;
  return (
    <button
      type="button"
      role={isChoice ? 'menuitemradio' : 'menuitem'}
      aria-checked={isChoice ? item.checked : undefined}
      aria-haspopup={item.options ? 'menu' : undefined}
      aria-label={item.value ? `${item.label}, ${item.value}` : item.label}
      tabIndex={-1}
      data-wedge={item.id}
      data-active={isActive || undefined}
      className="dial-wedge"
      style={{ clipPath: `path("${wedgePath(arc, radius)}")` }}
      onClick={onClick}
    >
      <span className="dial-label" style={{ left: radius + label.x, top: radius + label.y }}>
        {item.label}
      </span>
    </button>
  );
};

interface HubProps {
  menu: DialMenu;
  openItem: DialItem | null;
  value: string | null;
  lanes: Lanes | null;
  onClick: () => void;
}

/** The middle of the dial: what is being changed, or the value while circling. */
const Hub: React.FC<HubProps> = ({ menu, openItem, value, lanes, onClick }) => {
  if (openItem?.live || value !== null) {
    return (
      <button
        type="button"
        role="slider"
        data-hub
        tabIndex={-1}
        className="dial-hub"
        aria-label={openItem?.label ?? menu.hub}
        aria-valuenow={parseFloat(value ?? openItem?.value ?? '0')}
        onClick={onClick}
      >
        <span className="dial-value">{value ?? openItem?.value}</span>
        {value === null && <span className="dial-scope">{menu.hub}</span>}
      </button>
    );
  }
  return (
    <button type="button" data-hub tabIndex={-1} className="dial-hub" aria-label={openItem ? 'Back' : 'Close'} onClick={onClick}>
      {/* Small marks that the thumb can also slide to the side */}
      {lanes && lanes.left > 0 && <span aria-hidden="true" className="dial-mark" data-side="left" />}
      {openItem ? 'Back' : menu.hub}
      {lanes && lanes.right > 0 && <span aria-hidden="true" className="dial-mark" data-side="right" />}
    </button>
  );
};
