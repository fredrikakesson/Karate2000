import { AI_LEVELS, AiMem, aiInput, newAiMem } from './ai';
import { sfx, unlockAudio } from './audio';
import { settings, updateSettings } from './settings';
import { canDraw, drawText } from './font';
import { playMusic, unlockMusic } from './music';
import { consumeAnyPress, initInput, isTouchDevice, readInput, setTouchVisible } from './input';
import { Look, addFx, drawHud, drawMessage, drawScene } from './render';
import { FPS, H, Match, SimEvent, W, newMatch, step } from './sim';
import type { Lobby, LobbyPlayer, MatchLink } from './net/online';
import { makeCode, normalizeCode } from './net/codes';

// Nätkoden (Trystero) laddas först när man väljer nätspel, så att startsidan går snabbt
let onlineMod: Promise<typeof import('./net/online')> | null = null;
const online = () => (onlineMod ??= import('./net/online'));
import { RollbackSession } from './net/session';
import { button, h, hide, panel, show, typing } from './ui';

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

type Screen = 'press' | 'title' | 'settings' | 'fight' | 'next' | 'gameover' | 'net' | 'netfight';
let screen: Screen = 'press';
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
  playMusic(s === 'fight' || s === 'netfight' ? null : s === 'net' ? 'lobby' : 'menu');
  leaveBtn.hidden = s !== 'netfight';
  setTouchVisible(s === 'fight' || s === 'netfight');
  if (s === 'title') showTitleMenu();
  else if (s === 'settings') showSettings();
  else if (s !== 'net') hide();
}

function showSettings() {
  const toggle = (label: string, on: boolean, change: () => void) =>
    h('div', { class: 'row' },
      h('span', { textContent: label, class: 'grow' }),
      button(on ? 'PÅ' : 'AV', () => { change(); sfx.menu(); showSettings(); }, on ? 'main toggle' : 'toggle'));
  panel(
    h('h2', { textContent: 'INSTÄLLNINGAR' }),
    toggle('MUSIK', settings.music, () => updateSettings({ music: !settings.music })),
    toggle('LJUDEFFEKTER', settings.sfx, () => updateSettings({ sfx: !settings.sfx })),
    h('p', { textContent: 'Sparas i den här webbläsaren. På tangentbord stänger M av eller sätter på allt ljud.' }),
    h('div', { class: 'row' }, button('TILLBAKA', () => { sfx.menu(); setScreen('title'); })),
  );
}

function startCpu() { sfx.menu(); stage = 0; startBout(0); }

function showTitleMenu() {
  show(h('div', { class: 'menu' },
    button('MOT DATORN', startCpu, 'main'),
    button('MOT VÄN ONLINE', () => { sfx.menu(); void enterNet(); }, 'main'),
    button('INSTÄLLNINGAR', () => { sfx.menu(); setScreen('settings'); }),
  ));
}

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
document.addEventListener('touchmove', e => {
  const inMenu = (e.target as Element | null)?.closest?.('#ui .panel');
  if (e.touches.length > 1 || !inMenu) e.preventDefault();
}, { passive: false });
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

addEventListener('pointerdown', () => { unlockAudio(); unlockMusic(); }, { passive: true, capture: true });
addEventListener('keydown', e => {
  unlockAudio(); unlockMusic();
  if (typing()) return;
  if (e.code === 'KeyM') {
    const on = !(settings.music || settings.sfx);
    updateSettings({ music: on, sfx: on });
    if (screen === 'settings') showSettings();
  }
  if (screen === 'settings' && e.code === 'Escape') setScreen('title');
  if (screen === 'title' && !e.repeat && screenT > 20) {
    if (e.code === 'KeyN') { sfx.menu(); void enterNet(); }
    else if (['Enter', 'Space', 'KeyZ', 'KeyX', 'KeyJ', 'KeyK'].includes(e.code)) startCpu();
  }
  if (screen === 'netfight' && e.code === 'Escape') leaveNet('');
}, { capture: true });

function handleEvents(events: SimEvent[], me: 0 | 1 = 0) {
  for (const e of events) {
    switch (e.kind) {
      case 'swing': sfx.swing(); break;
      case 'hit': sfx.hit(e.value === 2); addFx('hit', e.x!, e.y!, e.value === 2); break;
      case 'block': sfx.block(); addFx('block', e.x!, e.y!); break;
      case 'jump': sfx.jump(); break;
      case 'land': sfx.land(); break;
      case 'start': sfx.start(); break;
      case 'point': sfx.point(); break;
      case 'win': (e.side === me ? sfx.win : sfx.lose)(); break;
    }
  }
}

function tick() {
  screenT++;
  time++;
  switch (screen) {
    case 'press':
      // Första trycket låser upp ljudet (webbläsarna kräver det) och startar menymusiken
      if (screenT > 10 && consumeAnyPress()) { sfx.menu(); setScreen('title'); }
      break;
    case 'title':
    case 'settings':
    case 'net':
      consumeAnyPress();
      break;
    case 'netfight':
      if (net) handleEvents(net.tick(readInput()), net.side);
      break;
    case 'fight': {
      const p1 = readInput();
      const p2 = aiInput(match, 1, aiLevel(), ai);
      step(match, [p1, p2]);
      handleEvents(match.events);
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
  if (screen === 'netfight' && net) {
    const m = net.game.m;
    drawScene(ctx, m, netLooks, time);
    drawHud(ctx, m, netLooks, `VINSTER ${net.game.wins[0]} - ${net.game.wins[1]}`);
    drawMessage(ctx, m);
    if (net.stalled > 20) drawText(ctx, 'VÄNTAR PÅ NÄTET...', W / 2, 92, '#ff9a7a', 1, 'center');
    if (net.desync) drawText(ctx, 'OSYNK', W - 4, 172, '#ff6a5a', 1, 'right');
    if (m.phase === 'over') drawText(ctx, 'NY MATCH STRAX', W / 2, 92, '#ffffff', 1, 'center');
    return;
  }
  if (screen === 'fight') {
    drawScene(ctx, match, looks, time);
    drawHud(ctx, match, looks, '');
    drawMessage(ctx, match);
    return;
  }
  // Menyskärmar ritas ovanpå en lugn bakgrundsscen
  const idle = newMatch();
  idle.f[0].act = 'idle'; idle.f[1].act = 'idle';
  const calm = screen === 'title' || screen === 'settings' || screen === 'press' || screen === 'net';
  drawScene(ctx, calm ? idle : match, [PLAYER, calm ? OPPONENTS[0].look : looks[1]], time);
  ctx.fillStyle = 'rgba(18, 12, 28, 0.72)';
  ctx.fillRect(0, 0, W, H);
  const blink = Math.floor(time / 30) % 2 === 0;
  if (screen === 'net' || screen === 'settings') {
    drawText(ctx, 'KARATE 2000', W / 2, 6, '#ffe27a', 2, 'center');
  } else if (screen === 'press') {
    drawText(ctx, 'KARATE', W / 2, 30, '#ffe27a', 4, 'center');
    drawText(ctx, '2000', W / 2, 64, '#ff7a5a', 4, 'center');
    if (blink) drawText(ctx, isTouchDevice() ? 'TRYCK FÖR ATT STARTA' : 'TRYCK PÅ EN TANGENT', W / 2, 116, '#ffffff', 1, 'center');
    drawText(ctx, 'REKORD ' + String(best).padStart(6, '0'), W / 2, 170, '#ffd24a', 1, 'center');
  } else if (screen === 'title') {
    drawText(ctx, 'KARATE', W / 2, 18, '#ffe27a', 4, 'center');
    drawText(ctx, '2000', W / 2, 50, '#ff7a5a', 4, 'center');
    drawText(ctx, isTouchDevice() ? 'SPAK: GÅ, HOPPA, HUKA. BAKÅT = BLOCK' : 'PILAR: GÅ, HOPPA, HUKA. BAKÅT = BLOCK', W / 2, 150, '#c8b8e8', 1, 'center');
    drawText(ctx, isTouchDevice() ? 'SLAG / SPARK + RIKTNING = OLIKA TEKNIKER' : 'Z = SLAG, X = SPARK, + RIKTNING', W / 2, 159, '#c8b8e8', 1, 'center');
    drawText(ctx, 'REKORD ' + String(best).padStart(6, '0'), W / 2, 170, '#ffd24a', 1, 'center');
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

// ---------- Nätspel ----------

const leaveBtn = document.getElementById('leave') as HTMLButtonElement;
leaveBtn.addEventListener('pointerdown', e => e.stopPropagation());
leaveBtn.onclick = () => leaveNet('');

const GUEST_LOOK: Look = { ...OPPONENTS[0].look };
let lobby: Lobby | null = null;
let link: MatchLink | null = null;
let net: RollbackSession | null = null;
let netLooks: [Look, Look] = [PLAYER, GUEST_LOOK];
let lobbyPlayers: LobbyPlayer[] = [];
let netView: 'menu' | 'waiting' = 'menu';
let netNote = '';
let pendingCode = '';
let waitText = '';
let challengedId = '';

// Namn får innehålla alla tecken som pixelfonten kan rita, inklusive å, ä, ö, é, ü m.fl.
function cleanName(n: string) { return [...n.toUpperCase()].filter(c => canDraw(c)).join('').replace(/\s+/g, ' ').trim().slice(0, 10); }
function loadName(): string {
  try { const n = cleanName(localStorage.getItem('karate2000-name') ?? ''); if (n) return n; } catch { /* */ }
  return 'SPELARE ' + Math.floor(10 + Math.random() * 90);
}
let myName = loadName();
function saveName(n: string) { myName = cleanName(n) || myName; try { localStorage.setItem('karate2000-name', myName); } catch { /* */ } lobby?.setName(myName); }

function inviteLink(code: string) {
  const relay = new URLSearchParams(location.search).get('relay');
  return location.origin + location.pathname + '?rum=' + code + (relay ? '&relay=' + encodeURIComponent(relay) : '');
}

async function enterNet(note = '') {
  netNote = note;
  netView = 'menu';
  setScreen('net');
  if (!lobby) {
    panel(h('h2', { textContent: 'ANSLUTER...' }));
    let mod;
    try { mod = await online(); } catch { onlineMod = null; panel(h('h2', { textContent: 'KUNDE INTE LADDA NÄTSPELET' }), h('p', { textContent: 'Kontrollera uppkopplingen och försök igen.' }), button('TILLBAKA', () => setScreen('title'))); return; }
    if (screen !== 'net' || lobby) { renderNet(); return; }
    lobby = new mod.Lobby(myName);
    lobby.onPlayers = list => { lobbyPlayers = list; if (screen === 'net' && netView === 'menu') renderNet(); };
    lobby.onChallenge = (from, code) => {
      if (screen !== 'net' || link) { lobby?.answer(from.id, code, false); return; }
      sfx.point();
      panel(
        h('h2', { textContent: 'UTMANING!' }),
        h('p', { textContent: `${from.name} vill möta dig.` }),
        h('div', { class: 'row' },
          button('ANTA', () => { lobby?.answer(from.id, code, true); joinMatch(code, false, `Ansluter till ${from.name}...`); }, 'main'),
          button('NEJ TACK', () => { lobby?.answer(from.id, code, false); renderNet(); }),
        ),
      );
    };
    lobby.onAnswer = (fromId, code, ok) => {
      if (fromId !== challengedId || code !== pendingCode) return;
      if (!ok) { cancelLink(); enterNet('Utmaningen avböjdes.'); }
      else waitText = 'Utmaningen antogs. Ansluter...';
      if (netView === 'waiting') renderNet();
    };
  }
  lobby.setBusy(false);
  renderNet();
}

function renderNet() {
  if (screen !== 'net') return;
  if (netView === 'waiting') {
    const url = inviteLink(pendingCode);
    const share = async () => {
      const nav = navigator as Navigator & { share?: (d: ShareData) => Promise<void> };
      try {
        if (nav.share) await nav.share({ title: 'Karate 2000', text: `Möt mig i Karate 2000! Kod: ${pendingCode}`, url });
        else { await navigator.clipboard.writeText(url); copied.textContent = 'Länken är kopierad!'; }
      } catch { /* avbrutet */ }
    };
    const copied = h('p', { textContent: '' });
    panel(
      h('h2', { textContent: 'VÄNTAR PÅ MOTSTÅNDARE' }),
      h('p', { textContent: waitText }),
      h('div', { class: 'code', textContent: pendingCode }),
      link?.host ? h('div', { class: 'row' }, button('DELA LÄNK', share, 'main wide')) : null,
      link?.host ? h('p', { textContent: 'Din vän kan öppna länken eller skriva in koden under "Gå med med kod".' }) : null,
      copied,
      h('div', { class: 'row' }, button('AVBRYT', () => { cancelLink(); enterNet(); })),
    );
    return;
  }
  const nameInput = h('input', { value: myName, maxLength: 10, onchange: () => { saveName(nameInput.value); nameInput.value = myName; } });
  const codeInput = h('input', { placeholder: 'KOD', maxLength: 8, autocapitalize: 'characters' } as Partial<HTMLInputElement>);
  const list = lobbyPlayers.length
    ? h('ul', {}, ...lobbyPlayers.map(p => h('li', {},
        h('span', { textContent: p.name }),
        p.busy ? h('span', { class: 'busy', textContent: 'SPELAR' }) : button('UTMANA', () => challenge(p), 'small'))))
    : h('p', { textContent: 'Ingen annan väntar just nu. Du syns här för andra som öppnar nätspelet.' });
  panel(
    h('h2', { textContent: 'MOT VÄN ONLINE' }),
    netNote ? h('p', { class: 'err', textContent: netNote }) : null,
    h('div', { class: 'row' }, h('span', { textContent: 'NAMN' }), nameInput),
    h('div', { class: 'row' }, button('SKAPA RUM OCH BJUD IN', createRoom, 'main wide')),
    h('div', { class: 'row' }, codeInput, button('GÅ MED', () => {
      const c = normalizeCode(codeInput.value);
      if (c.length >= 4) joinMatch(c, false, 'Ansluter till rummet...');
    })),
    h('p', { textContent: 'SPELARE I LOBBYN' }),
    list,
    h('div', { class: 'row' }, button('TILLBAKA', () => { cancelLink(); lobby?.leave(); lobby = null; setScreen('title'); })),
  );
}

function createRoom() {
  saveName(myName);
  joinMatch(makeCode(), true, 'Skicka koden eller länken till en vän.');
}

function challenge(p: LobbyPlayer) {
  const code = makeCode();
  challengedId = p.id;
  lobby?.challenge(p.id, code, myName);
  joinMatch(code, true, `Väntar på svar från ${p.name}...`);
}

async function joinMatch(code: string, host: boolean, text: string) {
  const mod = await online();
  cancelLink();
  pendingCode = code;
  waitText = text;
  netView = 'waiting';
  netNote = '';
  const l: MatchLink = new mod.MatchLink(code, host, myName);
  link = l;
  l.onReady = opp => {
    if (link !== l) return;
    const side: 0 | 1 = host ? 0 : 1;
    net = new RollbackSession(side, l);
    l.onMessage = msg => net?.receive(msg);
    const me: Look = { ...PLAYER, name: myName };
    const them: Look = { ...GUEST_LOOK, name: opp };
    // Värden har alltid vit dräkt till vänster, gästen röd till höger
    netLooks = side === 0 ? [me, them] : [{ ...PLAYER, name: opp }, { ...GUEST_LOOK, name: myName }];
    lobby?.setBusy(true);
    setScreen('netfight');
  };
  l.onLeft = () => { if (link === l) leaveNet('Motståndaren lämnade matchen.'); };
  l.onError = t => { if (link === l) { cancelLink(); enterNet(t); } };
  if (screen !== 'net') setScreen('net');
  renderNet();
}

function cancelLink() {
  link?.leave();
  link = null;
  net = null;
  challengedId = '';
}

function leaveNet(note: string) {
  cancelLink();
  enterNet(note);
}

// Inbjudningslänk: ?rum=KOD
{
  const code = normalizeCode(new URLSearchParams(location.search).get('rum') ?? '');
  if (code.length >= 4) {
    queueMicrotask(async () => { await enterNet(); await joinMatch(code, false, 'Ansluter till din vän...'); });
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
(window as unknown as { __k2000: unknown }).__k2000 = { get match() { return match; }, get screen() { return screen; }, get net() { return net; } };
setScreen('press');
