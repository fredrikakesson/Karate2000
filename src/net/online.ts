// Uppkoppling via Trystero: webbläsarna hittar varandra via publika Nostr-reläer och pratar
// sedan direkt med varandra över WebRTC. Ingen egen server behövs.
import { joinRoom } from 'trystero';
import type { Room } from 'trystero';
import type { NetMsg } from './session';
import { normalizeCode } from './codes';

const APP_ID = 'github.com/fredrikakesson/karate2000';
const PROTO = 2; // höj när spellogiken ändras, så att olika versioner inte möts
// ?relay=wss://... byter Nostr-relä (för test eller om de publika reläerna strular)
const customRelay = new URLSearchParams(location.search).get('relay');
const BASE = {
  appId: APP_ID,
  identity: 'none' as const,
  ...(customRelay ? { relayConfig: { urls: [customRelay] } } : {}),
};

// ---------- Lobby ----------

export interface LobbyPlayer { id: string; name: string; busy: boolean; }
interface Profile { name: string; busy: boolean; v: number; }
interface Challenge { code: string; name: string; }
interface Answer { code: string; ok: boolean; }

export class Lobby {
  private room: Room;
  private profile;
  private chal;
  private ans;
  onPlayers: (list: LobbyPlayer[]) => void = () => {};
  onChallenge: (from: LobbyPlayer, code: string) => void = () => {};
  onAnswer: (fromId: string, code: string, ok: boolean) => void = () => {};
  private selfId = '';

  constructor(name: string) {
    this.room = joinRoom(BASE, 'lobby-v' + PROTO);
    this.profile = this.room.makeUserState<Profile>('profile', { name, busy: false, v: PROTO });
    void this.profile.set({ name, busy: false, v: PROTO });
    this.chal = this.room.makeAction<Challenge>('challenge');
    this.ans = this.room.makeAction<Answer>('answer');
    void this.room.getSelf().then(s => { this.selfId = s.userId; this.emit(); });
    this.profile.onChange(() => this.emit());
    this.room.onUserLeave(() => this.emit());
    this.room.onUserJoin(() => this.emit());
    this.chal.onMessage((c, { userId }) => {
      const p = this.profile.get(userId);
      this.onChallenge({ id: userId, name: c.name || p?.name || 'OKÄND', busy: false }, normalizeCode(c.code));
    });
    this.ans.onMessage((a, { userId }) => this.onAnswer(userId, a.code, a.ok));
  }

  players(): LobbyPlayer[] {
    const all = this.profile.getAll();
    const users = this.room.getUsers();
    return Object.entries(all)
      .filter(([id, p]) => id !== this.selfId && p && p.v === PROTO && users[id])
      .map(([id, p]) => ({ id, name: p.name, busy: p.busy }));
  }
  private emit() { this.onPlayers(this.players()); }

  setBusy(busy: boolean) { void this.profile.set(p => ({ ...p, busy })); }
  setName(name: string) { void this.profile.set(p => ({ ...p, name })); }

  private peers(userId: string) { return this.room.getUsers()[userId]?.peerIds ?? []; }
  challenge(userId: string, code: string, name: string) { void this.chal.send({ code, name }, { target: this.peers(userId) }); }
  answer(userId: string, code: string, ok: boolean) { void this.ans.send({ code, ok }, { target: this.peers(userId) }); }

  leave() { void this.room.leave(); }
}

// ---------- Matchrum ----------

interface Hello { name: string; v: number; host: boolean; }

export class MatchLink {
  private room: Room;
  private hello;
  private data;
  private opponentId: string | null = null;
  opponentName = '';
  onReady: (opponentName: string) => void = () => {};
  onMessage: (msg: NetMsg) => void = () => {};
  onLeft: () => void = () => {};
  onError: (text: string) => void = () => {};
  private readySent = false;

  constructor(code: string, readonly host: boolean, private name: string) {
    this.room = joinRoom({ ...BASE, maxUsers: 2, password: 'k2000-' + code }, 'match-' + code);
    this.hello = this.room.makeAction<Hello>('hello');
    this.data = this.room.makeAction<NetMsg>('d');

    this.room.onUserJoin(({ userId }) => {
      if (this.opponentId && this.opponentId !== userId) return;
      void this.hello.send({ name: this.name, v: PROTO, host: this.host }, { target: this.room.getUsers()[userId]?.peerIds });
    }, { replay: true });
    this.hello.onMessage((h, { userId }) => {
      if (h.v !== PROTO) { this.onError('Motståndaren har en annan version av spelet. Ladda om sidan.'); return; }
      if (h.host === this.host) { this.onError(this.host ? 'Rummet används redan.' : 'Hittade ingen värd i rummet.'); return; }
      if (this.opponentId && this.opponentId !== userId) return;
      const first = !this.opponentId;
      this.opponentId = userId;
      this.opponentName = (h.name || 'MOTSTÅNDARE').slice(0, 12);
      // Svara så att båda säkert har hälsat
      if (first) void this.hello.send({ name: this.name, v: PROTO, host: this.host }, { target: this.room.getUsers()[userId]?.peerIds });
      if (!this.readySent) { this.readySent = true; this.onReady(this.opponentName); }
    });
    this.data.onMessage((m, { userId }) => { if (userId === this.opponentId) this.onMessage(m); });
    this.room.onUserLeave(({ userId }) => { if (userId === this.opponentId) this.onLeft(); });
    this.room.onError(e => {
      if (e.code === 'room-full') this.onError('Rummet är fullt.');
    });
  }

  send(msg: NetMsg) {
    if (!this.opponentId) return;
    void this.data.send(msg, { target: this.room.getUsers()[this.opponentId]?.peerIds }).catch(() => {});
  }

  leave() { void this.room.leave(); }
}
