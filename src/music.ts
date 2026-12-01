// Bakgrundsmusik. Filerna ligger i public/music/ och laddas först när de behövs.
// Saknas en fil spelas helt enkelt ingen musik.
export type Track = 'menu' | 'fight';

const SRC: Record<Track, string> = {
  menu: './music/menu.mp3',
  fight: './music/fight.mp3',
};
// Matchmusiken ligger lägre så att ljudeffekterna hörs
const VOLUME: Record<Track, number> = { menu: 0.55, fight: 0.25 };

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

/** Anropas vid första tryck/tangent, eftersom webbläsare kräver en användarhandling för ljud. */
export function unlockMusic() {
  if (unlocked) return;
  unlocked = true;
  apply();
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
