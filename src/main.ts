import { AI_LEVELS, AiMem, aiInput, newAiMem } from './ai';
import { sfx, toggleMute, unlockAudio } from './audio';
import { drawText } from './font';
import { playMusic, setMusicMuted, unlockMusic } from './music';
import { consumeAnyPress, initInput, isTouchDevice, readInput } from './input';
import { Look, addFx, drawHud, drawMessage, drawScene } from './render';
import { FPS, H, Match, W, newMatch, step } from './sim';

const canvas = document.getElementById('game') as HTMLCanvasElement;
const ctx = canvas.getContext('2d')!;
ctx.imageSmoothingEnabled = false;

function fit() {
  const s = Math.min(innerWidth / W, innerHeight / H);
  canvas.style.width = Math.floor(W * s) + 'px';
  canvas.style.height = Math.floor(H * s) + 'px';
}
addEventListener('resize', fit);
fit();
initInput();

// ---------- Spelare och motståndare ----------

const PLAYER: Look = { name: 'DU', gi: '#f4f0ea', giShade: '#b8b0c8', belt: '#1c1c22', skin: '#f0c090', hair: '#6a4028', band: '#3a8ae8' };

interface Opp { look: Look; rank: string; }
const OPPONENTS: Opp[] = [
  { rank: 'GULT BÄLTE', look: { name: 'ÖRJAN', gi: '#e0584e', giShade: '#9a3434', belt: '#f0d040', skin: '#e8b080', hair: '#c88a3a' } },
  { rank: 'ORANGE BÄLTE', look: { name: 'BRITT', gi: '#5a92e0', giShade: '#3a5a9a', belt: '#f08a30', skin: '#f2c6a0', hair: '#f0d890' } },
  { rank: 'GRÖNT BÄLTE', look: { name: 'MAJA', gi: '#9a62e0', giShade: '#5e3a96', belt: '#30a040', skin: '#c48860', hair: '#2a1a14' } },
  { rank: 'BLÅTT BÄLTE', look: { name: 'STIG', gi: '#44445a', giShade: '#2a2a3a', belt: '#3a6ae0', skin: '#e8b890', hair: '#8a8a8a' } },
  { rank: 'BRUNT BÄLTE', look: { name: 'LINNÉA', gi: '#30b0a8', giShade: '#1e7470', belt: '#7a4a2a', skin: '#8a5a3a', hair: '#1a1010' } },
  { rank: 'SVART BÄLTE', look: { name: 'MÄSTER BO', gi: '#f0d860', giShade: '#a8903a', belt: '#141414', skin: '#f0c8a0', hair: '#e8e8e8' } },
];

// ---------- Spelflöde ----------

type Screen = 'title' | 'fight' | 'next' | 'gameover';
let screen: Screen = 'title';
let screenT = 0;
let match: Match = newMatch();
let stage = 0;
let ai: AiMem = newAiMem();
let looks: [Look, Look] = [PLAYER, OPPONENTS[0].look];
let time = 0;

function loadBest(): number { try { return Number(localStorage.getItem('karate2000-best') ?? 0) || 0; } catch { return 0; } }
function saveBest(v: number) { try { localStorage.setItem('karate2000-best', String(v)); } catch { /* privat läge */ } }
let best = loadBest();

function opponent(): Opp { return OPPONENTS[Math.min(stage, OPPONENTS.length - 1)]; }
function aiLevel() { return AI_LEVELS[Math.min(stage, AI_LEVELS.length - 1)]; }

function startBout(score: number) {
  match = newMatch([score, 0]);
  looks = [PLAYER, opponent().look];
  ai = newAiMem();
  setScreen('fight');
}

function setScreen(s: Screen) {
  screen = s; screenT = 0; consumeAnyPress();
  playMusic(s === 'fight' ? 'fight' : 'menu');
}
playMusic('menu');

function isFullscreen(): boolean {
  const d = document as Document & { webkitFullscreenElement?: Element };
  return !!(d.fullscreenElement || d.webkitFullscreenElement) || matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches;
}
/** Begär helskärm och låst liggande läge. Måste anropas från ett tryck. */
function tryFullscreen() {
  if (!isTouchDevice() || isFullscreen()) return;
  const el = document.documentElement as HTMLElement & { webkitRequestFullscreen?: () => void };
  const p = el.requestFullscreen ? el.requestFullscreen({ navigationUI: 'hide' }) : (el.webkitRequestFullscreen?.(), undefined);
  const orient = window.screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> };
  Promise.resolve(p)
    .then(() => orient?.lock?.('landscape'))
    .catch(() => { /* stöds inte, t.ex. Safari på iPhone */ });
}
// Gå in i helskärm vid varje tryck utanför matchen, så att man kommer tillbaka om man lämnat den
addEventListener('pointerup', () => { if (screen !== 'fight') tryFullscreen(); });

// Spärra zoom: nypzoom (Safari), dubbeltryck och flerfingersgester
for (const ev of ['gesturestart', 'gesturechange', 'gestureend']) {
  document.addEventListener(ev, e => e.preventDefault(), { passive: false });
}
document.addEventListener('touchmove', e => { if (e.touches.length > 1 || (e as TouchEvent & { scale?: number }).scale !== 1) e.preventDefault(); }, { passive: false });
document.addEventListener('dblclick', e => e.preventDefault(), { passive: false });
let lastTouchEnd = 0;
document.addEventListener('touchend', e => {
  const now = performance.now();
  if (now - lastTouchEnd < 350) e.preventDefault();
  lastTouchEnd = now;
}, { passive: false });
addEventListener('contextmenu', e => e.preventDefault());

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  addEventListener('load', () => { navigator.serviceWorker.register('./sw.js').catch(() => {}); });
}

addEventListener('pointerdown', () => { unlockAudio(); unlockMusic(); }, { passive: true });
addEventListener('keydown', e => { unlockAudio(); unlockMusic(); if (e.code === 'KeyM') setMusicMuted(toggleMute()); });

function handleEvents(m: Match) {
  for (const e of m.events) {
    switch (e.kind) {
      case 'swing': sfx.swing(); break;
      case 'hit': sfx.hit(e.value === 2); addFx('hit', e.x!, e.y!, e.value === 2); break;
      case 'block': sfx.block(); addFx('block', e.x!, e.y!); break;
      case 'jump': sfx.jump(); break;
      case 'land': sfx.land(); break;
      case 'start': sfx.start(); break;
      case 'point': sfx.point(); break;
      case 'win': (e.side === 0 ? sfx.win : sfx.lose)(); break;
    }
  }
}

function tick() {
  screenT++;
  time++;
  switch (screen) {
    case 'title':
      if (screenT > 20 && consumeAnyPress()) {
        sfx.menu();
        stage = 0; startBout(0);
      }
      break;
    case 'fight': {
      const p1 = readInput();
      const p2 = aiInput(match, 1, aiLevel(), ai);
      step(match, [p1, p2]);
      handleEvents(match);
      if (match.phase === 'over' && match.pt > 150) {
        if (match.winner === 0) { stage++; setScreen('next'); }
        else {
          if (match.f[0].score > best) { best = match.f[0].score; saveBest(best); }
          setScreen('gameover');
        }
      }
      break;
    }
    case 'next':
      if (screenT > 150 || (screenT > 30 && consumeAnyPress())) startBout(match.f[0].score);
      break;
    case 'gameover':
      if (screenT > 60 && consumeAnyPress()) { sfx.menu(); setScreen('title'); }
      break;
  }
}

function render() {
  if (screen === 'fight') {
    drawScene(ctx, match, looks, time);
    drawHud(ctx, match, looks, '');
    drawMessage(ctx, match);
    return;
  }
  // Menyskärmar ritas ovanpå en lugn bakgrundsscen
  const idle = newMatch();
  idle.f[0].act = 'idle'; idle.f[1].act = 'idle';
  drawScene(ctx, screen === 'title' ? idle : match, [PLAYER, screen === 'title' ? OPPONENTS[0].look : looks[1]], time);
  ctx.fillStyle = 'rgba(18, 12, 28, 0.72)';
  ctx.fillRect(0, 0, W, H);
  const blink = Math.floor(time / 30) % 2 === 0;
  if (screen === 'title') {
    drawText(ctx, 'KARATE', W / 2, 30, '#ffe27a', 4, 'center');
    drawText(ctx, '2000', W / 2, 64, '#ff7a5a', 4, 'center');
    if (blink) drawText(ctx, isTouchDevice() ? 'TRYCK FÖR ATT BÖRJA' : 'TRYCK PÅ EN TANGENT', W / 2, 108, '#ffffff', 1, 'center');
    drawText(ctx, isTouchDevice() ? 'SPAK: GÅ, HOPPA, HUKA. BAKÅT = BLOCK' : 'PILAR: GÅ, HOPPA, HUKA. BAKÅT = BLOCK', W / 2, 128, '#c8b8e8', 1, 'center');
    drawText(ctx, isTouchDevice() ? 'SLAG / SPARK + RIKTNING = OLIKA TEKNIKER' : 'Z = SLAG, X = SPARK, + RIKTNING', W / 2, 138, '#c8b8e8', 1, 'center');
    drawText(ctx, 'REKORD ' + String(best).padStart(6, '0'), W / 2, 160, '#ffd24a', 1, 'center');
  } else if (screen === 'next') {
    const o = opponent();
    drawText(ctx, 'VINST!', W / 2, 34, '#ffe27a', 3, 'center');
    drawText(ctx, 'NÄSTA MOTSTÅNDARE', W / 2, 74, '#ffffff', 1, 'center');
    drawText(ctx, o.look.name, W / 2, 88, o.look.gi, 2, 'center');
    drawText(ctx, o.rank, W / 2, 108, '#c8b8e8', 1, 'center');
    drawText(ctx, 'POÄNG ' + String(match.f[0].score).padStart(6, '0'), W / 2, 130, '#ffd24a', 1, 'center');
  } else {
    drawText(ctx, 'SLUT', W / 2, 36, '#ff7a5a', 4, 'center');
    drawText(ctx, 'POÄNG ' + String(match.f[0].score).padStart(6, '0'), W / 2, 84, '#ffd24a', 2, 'center');
    drawText(ctx, 'REKORD ' + String(best).padStart(6, '0'), W / 2, 106, '#ffffff', 1, 'center');
    drawText(ctx, 'NÅDDE: ' + opponent().rank, W / 2, 120, '#c8b8e8', 1, 'center');
    if (blink && screenT > 60) drawText(ctx, 'TRYCK FÖR ATT FORTSÄTTA', W / 2, 150, '#ffffff', 1, 'center');
  }
}

// ---------- Huvudloop med fast tidssteg ----------

let last = performance.now();
let acc = 0;
const DT = 1000 / FPS;
function frame(now: number) {
  acc += Math.min(250, now - last);
  last = now;
  while (acc >= DT) { tick(); acc -= DT; }
  render();
  requestAnimationFrame(frame);
}
document.addEventListener('visibilitychange', () => { last = performance.now(); acc = 0; });
requestAnimationFrame(frame);

// För felsökning i konsolen
(window as unknown as { __k2000: unknown }).__k2000 = { get match() { return match; }, get screen() { return screen; } };
