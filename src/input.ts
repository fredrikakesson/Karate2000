import { IN } from './sim';
import { typing } from './ui';

// Tangentbord: piltangenter/WASD + Z/J = slag, X/K = spark
const KEYMAP: Record<string, number> = {
  ArrowLeft: IN.L, ArrowRight: IN.R, ArrowUp: IN.U, ArrowDown: IN.D,
  KeyA: IN.L, KeyD: IN.R, KeyW: IN.U, KeyS: IN.D,
  KeyZ: IN.A, KeyJ: IN.A, KeyX: IN.B, KeyK: IN.B,
};

let keys = 0;
let touchDir = 0;
let touchBtn = 0;
let anyPress = false;
let latch = 0; // knappar som trycktes sedan senaste avläsningen, så att snabba tryck inte missas

export function initInput() {
  addEventListener('keydown', e => {
    if (typing()) return;
    const b = KEYMAP[e.code];
    if (b) { keys |= b; latch |= b & (IN.A | IN.B); e.preventDefault(); }
    if (!e.repeat) anyPress = true;
  });
  addEventListener('keyup', e => { const b = KEYMAP[e.code]; if (b) keys &= ~b; });
  addEventListener('blur', () => { keys = 0; touchDir = 0; touchBtn = 0; });
  addEventListener('pointerdown', () => { anyPress = true; });
  initTouch();
}

export function readInput(): number { const v = keys | touchDir | touchBtn | latch; latch = 0; return v; }

/** Sant en gång efter varje ny knapptryckning/tryck på skärmen (för menyer). */
export function consumeAnyPress(): boolean { const p = anyPress; anyPress = false; return p; }

export function isTouchDevice(): boolean {
  return matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
}

let touchWanted = false;
let touchSeen = false;
/** Touchkontrollerna visas bara under matcher. */
export function setTouchVisible(v: boolean) {
  touchWanted = v;
  const root = document.getElementById('touch')!;
  root.hidden = !(v && (touchSeen || isTouchDevice()));
  if (root.hidden) { touchDir = 0; touchBtn = 0; }
}

function initTouch() {
  addEventListener('touchstart', () => { touchSeen = true; setTouchVisible(touchWanted); }, { once: true, passive: true });

  const stick = document.getElementById('stick')!;
  const base = document.getElementById('stick-base')!;
  const knob = document.getElementById('stick-knob')!;
  let sid: number | null = null, ox = 0, oy = 0;

  const place = (el: HTMLElement, x: number, y: number) => {
    el.style.left = x + 'px'; el.style.top = y + 'px'; el.style.bottom = 'auto';
  };
  // Viloläge i CSS-enheter, inte uppmätta pixlar: när kontrollerna är dolda (t.ex. på
  // startskärmen) har spakytan höjden 0, och då hamnade spaken uppe i hörnet på iPhone.
  const home = () => {
    for (const el of [base, knob]) {
      el.style.left = 'calc(100px + env(safe-area-inset-left, 0px))';
      el.style.top = 'calc(100% - 90px)';
      el.style.bottom = 'auto';
    }
  };
  home();

  const update = (cx: number, cy: number) => {
    let dx = cx - ox, dy = cy - oy;
    const d = Math.hypot(dx, dy);
    const max = 50;
    if (d > max) { dx = dx / d * max; dy = dy / d * max; }
    const r = stick.getBoundingClientRect();
    place(knob, ox - r.left + dx, oy - r.top + dy);
    touchDir = 0;
    if (d < 14) return;
    const a = Math.atan2(dy, dx) * 180 / Math.PI; // 0 = höger, 90 = ned
    if (a > -67.5 && a < 67.5) touchDir |= IN.R;
    if (a > 112.5 || a < -112.5) touchDir |= IN.L;
    if (a > 22.5 && a < 157.5) touchDir |= IN.D;
    if (a < -22.5 && a > -157.5) touchDir |= IN.U;
  };

  stick.addEventListener('pointerdown', e => {
    if (sid !== null) return;
    sid = e.pointerId;
    stick.setPointerCapture(e.pointerId);
    const r = stick.getBoundingClientRect();
    ox = e.clientX; oy = e.clientY;
    place(base, ox - r.left, oy - r.top);
    update(e.clientX, e.clientY);
    e.preventDefault();
  });
  stick.addEventListener('pointermove', e => { if (e.pointerId === sid) update(e.clientX, e.clientY); });
  const end = (e: PointerEvent) => {
    if (e.pointerId !== sid) return;
    sid = null; touchDir = 0; home();
  };
  stick.addEventListener('pointerup', end);
  stick.addEventListener('pointercancel', end);

  for (const el of Array.from(document.querySelectorAll<HTMLElement>('.btn'))) {
    const bit = el.dataset.btn === 'A' ? IN.A : IN.B;
    const ids = new Set<number>();
    el.addEventListener('pointerdown', e => {
      ids.add(e.pointerId); el.setPointerCapture(e.pointerId);
      touchBtn |= bit; latch |= bit; el.classList.add('on'); e.preventDefault();
      navigator.vibrate?.(8);
    });
    const up = (e: PointerEvent) => {
      ids.delete(e.pointerId);
      if (ids.size === 0) { touchBtn &= ~bit; el.classList.remove('on'); }
    };
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  }
}
