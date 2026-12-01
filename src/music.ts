// Bakgrundsmusik. Filerna ligger i public/music/ och laddas först när de behövs.
// Saknas en fil spelas helt enkelt ingen musik.
// Matcherna spelas utan musik för 80-talskänslans skull.
// 'lobby' (Kung Fu Circuit) är reserverad för väntan när man ansluter till en vän i nätspelet.
export type Track = 'menu' | 'lobby';

const SRC: Record<Track, string> = {
  menu: './music/menu.mp3',
  lobby: './music/lobby.mp3',
};
const VOLUME: Record<Track, number> = { menu: 0.55, lobby: 0.45 };

const players: Partial<Record<Track, HTMLAudioElement>> = {};
let current: Track | null = null;
let wanted: Track | null = null;
let unlocked = false;
let muted = false;

function player(t: Track): HTMLAudioElement {
  let a = players[t];
  if (!a) {
    a = new Audio(SRC[t]);
    a.loop = true;
    a.preload = 'auto';
    a.volume = VOLUME[t];
    players[t] = a;
  }
  return a;
}

function apply() {
  if (!unlocked) return;
  const next = muted ? null : wanted;
  if (next === current) return;
  if (current) {
    const old = player(current);
    old.pause();
  }
  current = next;
  if (next) {
    const a = player(next);
    a.currentTime = 0;
    a.play().catch(() => { /* fil saknas eller uppspelning blockerad */ });
  }
}

/** Anropas vid varje tryck/tangent. iPhone/Safari kräver att uppspelning startas från en användarhandling. */
export function unlockMusic() {
  if (!unlocked) {
    unlocked = true;
    apply();
    return;
  }
  // Om uppspelningen blockerades tidigare, försök igen vid nästa tryck
  if (current && !muted) {
    const a = player(current);
    if (a.paused) a.play().catch(() => {});
  }
}

export function playMusic(t: Track | null) { wanted = t; apply(); }

export function setMusicMuted(m: boolean) { muted = m; apply(); }

// Pausa när fliken/appen göms och fortsätt när den syns igen
document.addEventListener('visibilitychange', () => {
  if (!current) return;
  const a = player(current);
  if (document.hidden) a.pause();
  else a.play().catch(() => {});
});
