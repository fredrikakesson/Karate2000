import { drawText } from './font';
import { V } from './pose';
import { Fighter, GROUND, H, Match, W, WIN_HALVES, FPS, worldSkel } from './sim';

export interface Look {
  name: string;
  gi: string; giShade: string; belt: string;
  skin: string; hair: string; band?: string;
}

const OUT = '#1a1020';

// ---------- Hjälpfunktioner för pixelritning ----------

function stamp(ctx: CanvasRenderingContext2D, x: number, y: number, w: number) {
  ctx.fillRect(Math.round(x - w / 2), Math.round(y - w / 2), w, w);
}
function limb(ctx: CanvasRenderingContext2D, a: V, b: V, w: number) {
  const d = Math.hypot(b.x - a.x, b.y - a.y);
  const n = Math.max(1, Math.ceil(d));
  for (let i = 0; i <= n; i++) stamp(ctx, a.x + (b.x - a.x) * i / n, a.y + (b.y - a.y) * i / n, w);
}
function disc(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number) {
  cx = Math.round(cx); cy = Math.round(cy);
  for (let dy = -r; dy <= r; dy++) {
    const dx = Math.floor(Math.sqrt(r * r - dy * dy + 0.5));
    ctx.fillRect(cx - dx, cy + dy, dx * 2 + 1, 1);
  }
}
const lerpV = (a: V, b: V, t: number): V => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });

// ---------- Bakgrund: brygga i skärgården i solnedgång ----------

let bg: HTMLCanvasElement | null = null;

function rng(seed: number) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

function buildBackground(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d')!;
  const r = rng(7);

  // Himmel i band med rasterövergångar
  const sky = ['#1d1238', '#2b1650', '#45205f', '#6b2a6a', '#9a3a6c', '#c9506a', '#ea7a5e', '#f7a65a', '#fcd27a'];
  const top = 16, horizon = 104;
  const bandH = (horizon - top) / sky.length;
  for (let y = top; y < horizon; y++) {
    const f = (y - top) / bandH;
    const i = Math.min(sky.length - 1, Math.floor(f));
    const frac = f - i;
    for (let x = 0; x < W; x++) {
      const bayer = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]][y & 3][x & 3] / 16;
      const use = frac > 0.55 && i + 1 < sky.length && (frac - 0.55) / 0.45 > bayer ? i + 1 : i;
      g.fillStyle = sky[use];
      g.fillRect(x, y, 1, 1);
    }
  }
  // Stjärnor högt upp
  g.fillStyle = '#e8d8ff';
  for (let i = 0; i < 40; i++) g.fillRect(Math.floor(r() * W), top + Math.floor(r() * 30), 1, 1);

  // Sol med ränder
  const sx = 236, sy = 88, sr = 20;
  for (let y = -sr; y <= sr; y++) {
    const yy = sy + y;
    if (yy >= horizon) break;
    if (y > 2 && ((y - 2) % 5 === 0 || (y > 10 && (y - 2) % 5 === 1))) continue;
    const dx = Math.floor(Math.sqrt(sr * sr - y * y));
    g.fillStyle = y < -8 ? '#fff2a8' : y < 4 ? '#ffd86a' : '#ffb04a';
    g.fillRect(sx - dx, yy, dx * 2 + 1, 1);
  }

  // Moln
  const cloud = (x: number, y: number, w: number, col: string) => {
    g.fillStyle = col;
    g.fillRect(x, y, w, 2);
    g.fillRect(x + 4, y - 1, w - 10, 1);
    g.fillRect(x + 8, y + 2, w - 14, 1);
  };
  cloud(30, 40, 46, '#7a3a78'); cloud(150, 30, 60, '#5c2a68'); cloud(200, 62, 52, '#d86a72'); cloud(60, 70, 40, '#b4506e');

  // Öar i fjärran
  const island = (x0: number, x1: number, h: number, col: string, trees: number) => {
    g.fillStyle = col;
    for (let x = x0; x < x1; x++) {
      const t = (x - x0) / (x1 - x0);
      const hh = Math.round(Math.sin(t * Math.PI) * h);
      g.fillRect(x, horizon - hh, 1, hh);
    }
    for (let i = 0; i < trees; i++) {
      const tx = Math.floor(x0 + 4 + r() * (x1 - x0 - 8));
      const t = (tx - x0) / (x1 - x0);
      const base = horizon - Math.round(Math.sin(t * Math.PI) * h);
      const th = 6 + Math.floor(r() * 7);
      for (let k = 0; k < th; k++) {
        const w = Math.max(1, Math.floor((k / th) * 4));
        g.fillRect(tx - Math.floor(w / 2), base - th + k, w, 1);
      }
    }
  };
  island(-10, 70, 9, '#3a1f4a', 9);
  island(120, 175, 5, '#4a2854', 4);
  island(270, 340, 7, '#3a1f4a', 7);

  // Fyr på ön till höger
  g.fillStyle = '#f0e6e0'; g.fillRect(296, 82, 5, 17);
  g.fillStyle = '#c83a3a'; g.fillRect(296, 86, 5, 3); g.fillRect(296, 93, 5, 3);
  g.fillStyle = '#ffe680'; g.fillRect(297, 79, 3, 3);
  g.fillStyle = '#2a1830'; g.fillRect(295, 78, 7, 1);

  // Röda sjöbodar på vänstra ön
  const bod = (x: number, w: number, h: number) => {
    const y = horizon - h;
    g.fillStyle = '#9c2a26'; g.fillRect(x, y, w, h);
    g.fillStyle = '#f2e8dc'; g.fillRect(x, y, 1, h); g.fillRect(x + w - 1, y, 1, h);
    g.fillStyle = '#2a1830';
    for (let k = 0; k < Math.ceil(w / 2) + 1; k++) g.fillRect(x - 1 + k, y - k, w + 2 - k * 2, 1);
    g.fillStyle = '#ffd27a'; g.fillRect(x + Math.floor(w / 2) - 1, y + 3, 2, 2);
  };
  bod(14, 12, 9); bod(30, 9, 7); bod(46, 13, 10);

  // Vatten
  for (let y = horizon; y < 132; y++) {
    const t = (y - horizon) / 28;
    g.fillStyle = t < 0.3 ? '#3b2a6a' : t < 0.6 ? '#2c2260' : '#221a52';
    g.fillRect(0, y, W, 1);
  }

  // Bryggans räcke med pollare och rep
  g.fillStyle = '#2b1a24'; g.fillRect(0, 126, W, 4);
  for (let x = 6; x < W; x += 38) {
    g.fillStyle = OUT; g.fillRect(x - 1, 112, 8, 16);
    g.fillStyle = '#6b4632'; g.fillRect(x, 113, 6, 14);
    g.fillStyle = '#8a5c40'; g.fillRect(x, 113, 2, 14);
    g.fillStyle = '#3a2530'; g.fillRect(x - 1, 111, 8, 2);
  }
  g.fillStyle = '#c8a878';
  for (let x = 6; x < W - 38; x += 38) {
    for (let k = 0; k <= 38; k++) {
      const sag = Math.round(Math.sin((k / 38) * Math.PI) * 4);
      g.fillRect(x + 3 + k, 116 + sag, 1, 1);
    }
  }

  // Bryggdäck: plankor som blir bredare närmare kameran
  const deckTop = 130;
  let y = deckTop, i = 0;
  while (y < H) {
    const h = 3 + Math.floor((y - deckTop) / 9);
    g.fillStyle = i % 2 ? '#8a5a3c' : '#9a6844';
    g.fillRect(0, y, W, h);
    g.fillStyle = '#5a3828';
    g.fillRect(0, y + h - 1, W, 1);
    // plankskarvar
    g.fillStyle = '#6a4430';
    const off = (i * 37) % 60;
    for (let x = off; x < W; x += 60 + (i % 3) * 11) g.fillRect(x, y, 1, h - 1);
    y += h; i++;
  }
  // Ljusglans från solen på däcket
  g.fillStyle = 'rgba(255, 190, 120, 0.12)';
  g.fillRect(170, deckTop, 140, H - deckTop);

  // HUD-list
  g.fillStyle = '#120c1c'; g.fillRect(0, 0, W, 16);
  g.fillStyle = '#3a2a5a'; g.fillRect(0, 16, W, 1);
  return c;
}

// ---------- Fighter ----------

export function drawFighter(ctx: CanvasRenderingContext2D, f: Fighter, look: Look) {
  const s = worldSkel(f);
  const skirt = lerpV(s.hip, s.neck, -0.18);
  const front = f.face;

  // Skugga
  ctx.fillStyle = 'rgba(30, 10, 30, 0.35)';
  const sw = Math.max(8, 16 - f.y / 4);
  ctx.fillRect(Math.round(f.x - sw / 2), GROUND - 1, Math.round(sw), 2);

  const parts = (outline: boolean) => {
    const o = outline ? 2 : 0;
    const col = (c: string) => { ctx.fillStyle = outline ? OUT : c; };
    // bakre arm
    col(look.giShade); limb(ctx, s.neck, s.be, 4 + o); limb(ctx, s.be, s.bh, 4 + o);
    col(look.skin); stamp(ctx, s.bh.x, s.bh.y, 3 + o);
    // bakre ben
    col(look.giShade); limb(ctx, s.hip, s.bk, 5 + o); limb(ctx, s.bk, s.bf, 5 + o);
    col(look.skin); stamp(ctx, s.bf.x + front, s.bf.y + 1, 3 + o); stamp(ctx, s.bf.x + front * 2, s.bf.y + 1, 2 + o);
    // bål
    col(look.gi); limb(ctx, skirt, s.neck, 9 + o);
    // främre ben
    col(look.gi); limb(ctx, s.hip, s.fk, 5 + o); limb(ctx, s.fk, s.ff, 5 + o);
    col(look.skin); stamp(ctx, s.ff.x + front, s.ff.y + 1, 3 + o); stamp(ctx, s.ff.x + front * 2, s.ff.y + 1, 2 + o);
    // huvud
    col(look.skin); disc(ctx, s.head.x, s.head.y, 5 + (outline ? 1 : 0));
    // främre arm
    col(look.gi); limb(ctx, s.neck, s.fe, 4 + o); limb(ctx, s.fe, s.fh, 4 + o);
    col(look.skin); stamp(ctx, s.fh.x, s.fh.y, 3 + o);
  };
  parts(true);
  parts(false);

  // Detaljer: kragens V, bälte, hår, öga
  ctx.fillStyle = look.skin;
  stamp(ctx, s.neck.x + front, s.neck.y + 1, 2);
  ctx.fillStyle = look.belt;
  const bc = lerpV(s.hip, s.neck, 0.08);
  const tl = Math.hypot(s.neck.x - s.hip.x, s.neck.y - s.hip.y) || 1;
  const px = -(s.neck.y - s.hip.y) / tl, py = (s.neck.x - s.hip.x) / tl;
  limb(ctx, { x: bc.x - px * 4, y: bc.y - py * 4 }, { x: bc.x + px * 4, y: bc.y + py * 4 }, 2);
  const knot = { x: bc.x + front * 3, y: bc.y };
  ctx.fillRect(Math.round(knot.x), Math.round(knot.y + 1), 1, 3);
  ctx.fillRect(Math.round(knot.x + front), Math.round(knot.y + 1), 1, 2);

  // Hår: bakre halvan av huvudet
  const hx = Math.round(s.head.x), hy = Math.round(s.head.y);
  ctx.fillStyle = look.hair;
  for (let dy = -5; dy <= 1; dy++) {
    const dx = Math.floor(Math.sqrt(25 - dy * dy + 0.5));
    if (front === 1) ctx.fillRect(hx - dx, hy + dy, dy < -2 ? dx * 2 + 1 : dx + 1, 1);
    else ctx.fillRect(dy < -2 ? hx - dx : hx, hy + dy, dy < -2 ? dx * 2 + 1 : dx + 1, 1);
  }
  if (look.band) {
    ctx.fillStyle = look.band;
    ctx.fillRect(hx - 5, hy - 3, 11, 2);
    ctx.fillRect(hx - front * 6 - (front === 1 ? 1 : 0), hy - 2, 2, 1);
    ctx.fillRect(hx - front * 7 - (front === 1 ? 1 : 0), hy - 1, 2, 1);
  }
  ctx.fillStyle = OUT;
  ctx.fillRect(hx + front * 2, hy - 1, 1, 1);
}

// ---------- Effekter ----------

interface Fx { x: number; y: number; t: number; kind: 'hit' | 'block' | 'dust'; big?: boolean; }
const fx: Fx[] = [];
export function addFx(kind: Fx['kind'], x: number, y: number, big = false) { fx.push({ kind, x, y, t: 0, big }); }

function drawFx(ctx: CanvasRenderingContext2D) {
  for (let i = fx.length - 1; i >= 0; i--) {
    const e = fx[i];
    e.t++;
    const life = e.kind === 'dust' ? 16 : 14;
    if (e.t > life) { fx.splice(i, 1); continue; }
    const x = Math.round(e.x), y = Math.round(e.y);
    if (e.kind === 'hit') {
      const r = (e.big ? 3 : 2) + e.t;
      ctx.fillStyle = e.t < 4 ? '#ffffff' : e.t < 8 ? '#ffe27a' : '#ff8a4a';
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2;
        const rr = k % 2 ? r * 0.6 : r;
        ctx.fillRect(Math.round(x + Math.cos(a) * rr), Math.round(y + Math.sin(a) * rr), 2, 2);
      }
      if (e.t < 4) disc(ctx, x, y, e.big ? 4 : 3);
    } else if (e.kind === 'block') {
      ctx.fillStyle = e.t < 5 ? '#ffffff' : '#9ad0ff';
      const r = 2 + e.t / 2;
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * Math.PI * 2;
        ctx.fillRect(Math.round(x + Math.cos(a) * r), Math.round(y + Math.sin(a) * r), 1, 1);
      }
    } else {
      ctx.fillStyle = 'rgba(220, 190, 160, 0.6)';
      ctx.fillRect(x - e.t, y - Math.floor(e.t / 4), 2, 1);
      ctx.fillRect(x + e.t, y - Math.floor(e.t / 4), 2, 1);
    }
  }
}

// ---------- Animerade detaljer ----------

function drawAnimated(ctx: CanvasRenderingContext2D, time: number) {
  // Glitter i vattnet under solen
  for (let i = 0; i < 26; i++) {
    const y = 106 + ((i * 7) % 20);
    const spread = 8 + (y - 104) * 1.5;
    const x = 236 + Math.sin(i * 12.9 + time * 0.03 * (1 + (i % 3))) * spread;
    const on = Math.sin(time * 0.15 + i * 2.1) > 0.2;
    if (on) {
      ctx.fillStyle = i % 3 ? '#ffc86a' : '#fff0b0';
      ctx.fillRect(Math.round(x), y, 2 + (i % 2), 1);
    }
  }
  for (let i = 0; i < 12; i++) {
    const y = 108 + ((i * 11) % 20);
    const x = ((i * 53 + time * 0.2) % (W + 20)) - 10;
    ctx.fillStyle = '#5a4a90';
    ctx.fillRect(Math.round(x), y, 4, 1);
  }
  // Måsar
  for (let i = 0; i < 3; i++) {
    const x = ((time * (0.25 + i * 0.07) + i * 120) % (W + 40)) - 20;
    const y = 44 + i * 14 + Math.sin(time * 0.02 + i) * 4;
    const flap = Math.floor(time / (10 + i * 2)) % 2;
    ctx.fillStyle = '#f4ecf0';
    ctx.fillRect(Math.round(x), Math.round(y), 1, 1);
    ctx.fillRect(Math.round(x) - 2, Math.round(y) - flap, 2, 1);
    ctx.fillRect(Math.round(x) + 1, Math.round(y) - flap, 2, 1);
    ctx.fillRect(Math.round(x) - 3, Math.round(y) - 1 + flap * 0, 1, 1);
    ctx.fillRect(Math.round(x) + 3, Math.round(y) - 1, 1, 1);
  }
}

// ---------- HUD ----------

function drawPoints(ctx: CanvasRenderingContext2D, x: number, halves: number, rightAlign: boolean) {
  for (let i = 0; i < WIN_HALVES / 2; i++) {
    const cx = rightAlign ? x - i * 10 : x + i * 10;
    ctx.fillStyle = '#4a3a6a'; disc(ctx, cx, 11, 3);
    const fill = halves - i * 2;
    if (fill >= 2) { ctx.fillStyle = '#ffd24a'; disc(ctx, cx, 11, 3); }
    else if (fill === 1) {
      ctx.fillStyle = '#ffd24a';
      for (let dy = -3; dy <= 3; dy++) {
        const dx = Math.floor(Math.sqrt(9 - dy * dy + 0.5));
        ctx.fillRect(cx - dx, 11 + dy, dx + 1, 1);
      }
    }
  }
}

export function drawHud(ctx: CanvasRenderingContext2D, m: Match, looks: [Look, Look], level: string) {
  drawText(ctx, looks[0].name, 4, 2, '#ffffff');
  drawText(ctx, String(m.f[0].score).padStart(6, '0'), 4, 9, '#ffd24a', 1, 'left', null);
  drawPoints(ctx, 50, m.f[0].halves, false);
  drawText(ctx, looks[1].name, W - 4, 2, '#ffffff', 1, 'right');
  drawText(ctx, String(m.f[1].score).padStart(6, '0'), W - 4, 9, '#ffd24a', 1, 'right', null);
  drawPoints(ctx, W - 50, m.f[1].halves, true);
  const secs = m.suddenDeath ? '--' : String(Math.ceil(m.clock / FPS)).padStart(2, '0');
  drawText(ctx, secs, W / 2, 2, m.clock < 5 * FPS && !m.suddenDeath ? '#ff6a5a' : '#ffffff', 2, 'center');
  if (level) drawText(ctx, level, W / 2, 20, '#d8c8f0', 1, 'center');
}

export function drawMessage(ctx: CanvasRenderingContext2D, m: Match) {
  if (m.msg) {
    const big = m.msg.length <= 12;
    drawText(ctx, m.msg, W / 2, 48, '#ffe27a', big ? 3 : 2, 'center');
    if (m.sub) drawText(ctx, m.sub, W / 2, 74, '#ffffff', 1, 'center');
  } else if (m.sub && m.phase === 'fight' && m.suddenDeath) {
    drawText(ctx, m.sub, W / 2, 28, '#ff9a7a', 1, 'center');
  }
}

export function drawScene(ctx: CanvasRenderingContext2D, m: Match, looks: [Look, Look], time: number) {
  if (!bg) bg = buildBackground();
  ctx.drawImage(bg, 0, 0);
  drawAnimated(ctx, time);
  // Rita den som är i luften eller anfaller sist så den hamnar överst
  const order = [0, 1].sort((a, b) => (m.f[a].y - m.f[b].y) || (a - b));
  for (const i of order) drawFighter(ctx, m.f[i], looks[i]);
  drawFx(ctx);
}
