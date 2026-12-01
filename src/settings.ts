// Inställningar som sparas i webbläsaren mellan besöken.
import { setSfxMuted } from './audio';
import { setMusicMuted } from './music';

export interface Settings { music: boolean; sfx: boolean; }
const KEY = 'karate2000-settings';

function load(): Settings {
  const def: Settings = { music: true, sfx: true };
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const s = JSON.parse(raw) as Partial<Settings>;
      return { music: s.music !== false, sfx: s.sfx !== false };
    }
  } catch { /* privat läge eller trasigt värde */ }
  return def;
}

export const settings: Settings = load();

function apply() {
  setMusicMuted(!settings.music);
  setSfxMuted(!settings.sfx);
}
apply();

export function updateSettings(change: Partial<Settings>) {
  Object.assign(settings, change);
  try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch { /* */ }
  apply();
}
