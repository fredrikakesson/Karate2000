// Rollback-nätkod. Båda spelarna kör samma deterministiska simulering. Den egna inputen skickas
// varje bildruta; motståndarens input gissas (förra kända värdet) tills den kommer fram, och om
// gissningen var fel spolas spelet tillbaka till den bildrutan och räknas om.
import { FPS, Match, SimEvent, cloneMatch, newMatch, step } from '../sim';

export const INPUT_DELAY = 2;      // bildrutor fördröjning på egen input (döljer det mesta av pingen)
export const MAX_ROLLBACK = 12;    // så här långt före motståndaren får vi ligga innan vi väntar
const RESEND = 12;                 // varje paket innehåller de senaste N inputs (tål tappade paket)
const SUM_EVERY = 60;

export interface NetGame { m: Match; wins: [number, number]; }

export type NetMsg =
  | { t: 'in'; f: number; i: number[]; cf: number; adv: number }
  | { t: 'sum'; f: number; h: number };

export interface Link { send(msg: NetMsg): void; }

export function newNetGame(): NetGame { return { m: newMatch(), wins: [0, 0] }; }

function cloneGame(g: NetGame): NetGame { return { m: cloneMatch(g.m), wins: [g.wins[0], g.wins[1]] }; }

/** Ett steg i nätspelet. Efter en avgjord match startar nästa automatiskt, likadant hos båda. */
export function stepNetGame(g: NetGame, inputs: [number, number]) {
  step(g.m, inputs);
  if (g.m.phase === 'over' && g.m.pt === 1) g.wins[g.m.winner as 0 | 1]++;
  if (g.m.phase === 'over' && g.m.pt >= 240) {
    const events = g.m.events;
    g.m = newMatch([g.m.f[0].score, g.m.f[1].score]);
    g.m.events = events;
  }
}

function hashGame(g: NetGame): number {
  const m = g.m;
  const nums = [m.frame, m.pt, m.clock, m.hitstop, g.wins[0], g.wins[1]];
  for (const f of m.f) nums.push(f.x, f.y, f.vx, f.vy, f.t, f.halves, f.score, f.face, f.stun);
  let h = 2166136261;
  for (const n of nums) {
    const s = n.toFixed(4);
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    h ^= m.phase.length + m.f[0].act.length * 7 + m.f[1].act.length * 13;
  }
  return h >>> 0;
}

export class RollbackSession {
  game: NetGame = newNetGame();
  frame = 0;                         // nästa bildruta som ska simuleras
  readonly local: number[] = [];     // egen input per bildruta
  readonly remote: number[] = [];    // bekräftad motståndarinput per bildruta (undefined = okänd)
  private used: number[] = [];       // vilken motståndarinput som användes vid simuleringen
  private snaps = new Map<number, NetGame>();
  private confirmed = -1;            // högsta bildruta där all motståndarinput är känd i följd
  private rollbackFrom: number | null = null;
  private remoteFrame = 0;           // motståndarens senaste rapporterade bildruta
  private remoteAdv = 0;             // hur långt före oss motståndaren tycker att den ligger
  private skipCredit = 0;
  private sums = new Map<number, number>();
  private remoteSums = new Map<number, number>();
  stalled = 0;
  desync = false;
  rollbacks = 0;

  constructor(readonly side: 0 | 1, private link: Link) {
    for (let f = 0; f < INPUT_DELAY; f++) { this.local[f] = 0; this.remote[f] = 0; }
    this.confirmed = INPUT_DELAY - 1;
  }

  receive(msg: NetMsg) {
    if (msg.t === 'in') {
      if (msg.cf >= this.remoteFrame) { this.remoteFrame = msg.cf; this.remoteAdv = msg.adv; }
      for (let k = 0; k < msg.i.length; k++) {
        const f = msg.f + k;
        if (this.remote[f] !== undefined) continue;
        this.remote[f] = msg.i[k];
        if (f < this.frame && this.used[f] !== msg.i[k]) {
          this.rollbackFrom = this.rollbackFrom === null ? f : Math.min(this.rollbackFrom, f);
        }
      }
      while (this.remote[this.confirmed + 1] !== undefined) this.confirmed++;
    } else if (msg.t === 'sum') {
      this.remoteSums.set(msg.f, msg.h);
      this.checkSum(msg.f);
    }
  }

  private checkSum(f: number) {
    const a = this.sums.get(f), b = this.remoteSums.get(f);
    if (a !== undefined && b !== undefined) {
      if (a !== b) this.desync = true;
      this.sums.delete(f); this.remoteSums.delete(f);
    }
  }

  private predict(f: number): number {
    for (let k = Math.min(f, this.confirmed); k >= 0; k--) {
      const v = this.remote[k];
      if (v !== undefined) return v;
    }
    return 0;
  }

  private inputsFor(f: number, remoteIn: number): [number, number] {
    return this.side === 0 ? [this.local[f], remoteIn] : [remoteIn, this.local[f]];
  }

  private simulate(collect: SimEvent[] | null) {
    const f = this.frame;
    this.snaps.set(f, cloneGame(this.game));
    const r = this.remote[f] !== undefined ? this.remote[f] : this.predict(f);
    this.used[f] = r;
    stepNetGame(this.game, this.inputsFor(f, r));
    if (collect) collect.push(...this.game.m.events);
    this.frame++;
  }

  /** Körs en gång per 60 Hz-tick med egen input. Returnerar ljud/effekt-händelser att spela upp. */
  tick(localInput: number): SimEvent[] {
    const events: SimEvent[] = [];

    // Rulla tillbaka om en gissning visade sig vara fel
    if (this.rollbackFrom !== null) {
      const from = this.rollbackFrom;
      this.rollbackFrom = null;
      const snap = this.snaps.get(from);
      if (snap) {
        const target = this.frame;
        this.game = cloneGame(snap);
        this.frame = from;
        while (this.frame < target) this.simulate(null);
        this.rollbacks++;
      }
    }

    // Vänta om vi ligger för långt före motståndaren
    if (this.frame - this.confirmed > MAX_ROLLBACK) {
      this.stalled++;
      this.sendInputs();
      return events;
    }
    // Mjuk tidssynk: ligger vi stadigt före, hoppa över en tick då och då
    // (egen fördel - motståndarens fördel) / 2 tar bort pingen ur måttet
    const ahead = (this.frame - this.remoteFrame - this.remoteAdv) / 2;
    this.skipCredit += ahead > 1 ? 0.1 * (ahead - 1) : -0.05;
    this.skipCredit = Math.max(0, Math.min(1.5, this.skipCredit));
    if (this.skipCredit >= 1) { this.skipCredit = 0; this.sendInputs(); return events; }
    this.stalled = 0;

    this.local[this.frame + INPUT_DELAY] = localInput;
    this.sendInputs();
    this.simulate(events);

    // Kontrollsummor för att upptäcka osynk
    const safe = Math.min(this.confirmed + 1, this.frame);
    for (const [f, g] of this.snaps) {
      if (f <= safe && f % SUM_EVERY === 0 && f > 0 && !this.sums.has(f) && !this.sentSum.has(f)) {
        const h = hashGame(g);
        this.sums.set(f, h); this.sentSum.add(f);
        this.link.send({ t: 'sum', f, h });
        this.checkSum(f);
      }
    }
    // Rensa gamla ögonblicksbilder
    for (const f of this.snaps.keys()) if (f < this.confirmed - 2) this.snaps.delete(f);
    if (this.sentSum.size > 50) this.sentSum.clear();
    return events;
  }
  private sentSum = new Set<number>();

  private sendInputs() {
    const last = this.frame + INPUT_DELAY;
    const first = Math.max(0, last - RESEND + 1);
    const i: number[] = [];
    for (let f = first; f <= last; f++) i.push(this.local[f] ?? 0);
    // Skicka bara bildrutor vi faktiskt har satt
    while (i.length && this.local[first + i.length - 1] === undefined) i.pop();
    this.link.send({ t: 'in', f: first, i, cf: this.frame, adv: this.frame - this.remoteFrame });
  }

  get latencyFrames() { return Math.max(0, this.frame - this.confirmed); }
  get seconds() { return this.frame / FPS; }
}
