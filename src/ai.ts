// Datormotståndare. Producerar samma sorts input som en spelare, så simuleringen vet inte skillnad.
import { AttackName, Fighter, IN, MOVES, Match, isAttack, worldSkel } from './sim';

export interface AiLevel { react: number; block: number; aggro: number; punish: number; }

export const AI_LEVELS: AiLevel[] = [
  { react: 24, block: 0.12, aggro: 0.03, punish: 0.2 },
  { react: 20, block: 0.25, aggro: 0.045, punish: 0.35 },
  { react: 16, block: 0.38, aggro: 0.06, punish: 0.5 },
  { react: 13, block: 0.5, aggro: 0.075, punish: 0.6 },
  { react: 10, block: 0.6, aggro: 0.09, punish: 0.7 },
  { react: 8, block: 0.7, aggro: 0.1, punish: 0.8 },
  { react: 6, block: 0.8, aggro: 0.12, punish: 0.9 },
];

interface Reach { name: AttackName; reach: number; btn: number; dir: 'none' | 'up' | 'down' | 'fwd' | 'back'; }

const INPUT_FOR: Record<AttackName, { btn: number; dir: Reach['dir'] }> = {
  punchMid: { btn: IN.A, dir: 'none' }, punchHigh: { btn: IN.A, dir: 'up' }, punchLow: { btn: IN.A, dir: 'down' },
  lunge: { btn: IN.A, dir: 'fwd' }, kickMid: { btn: IN.B, dir: 'none' }, kickHigh: { btn: IN.B, dir: 'up' },
  sweep: { btn: IN.B, dir: 'down' }, flyKick: { btn: IN.B, dir: 'fwd' }, rearKick: { btn: IN.B, dir: 'back' },
};

let reaches: Reach[] | null = null;
function getReaches(): Reach[] {
  if (reaches) return reaches;
  reaches = (Object.keys(MOVES) as AttackName[]).map(name => {
    const mv = MOVES[name];
    const f = { x: 0, y: 0, face: 1, act: name, t: mv.start } as Fighter;
    const p = worldSkel(f)[mv.limb];
    let reach = p.x + 5;
    if (mv.step) reach += mv.step * mv.start;
    if (name === 'flyKick') reach += 30;
    return { name, reach, ...INPUT_FOR[name] };
  });
  return reaches;
}

export interface AiMem { hold: number; bits: number; seen: number; rand: () => number; }
export function newAiMem(): AiMem {
  return { hold: 0, bits: 0, seen: -1, rand: Math.random };
}

export function aiInput(m: Match, side: 0 | 1, lv: AiLevel, mem: AiMem): number {
  const me = m.f[side], op = m.f[1 - side];
  if (m.phase !== 'fight') { mem.hold = 0; return 0; }
  const toward = op.x > me.x ? IN.R : IN.L;
  const away = toward === IN.R ? IN.L : IN.R;
  const dist = Math.abs(op.x - me.x);
  const r = mem.rand;
  const dirBits = (d: Reach['dir']) => d === 'up' ? IN.U : d === 'down' ? IN.D : d === 'fwd' ? toward : d === 'back' ? away : 0;

  // Försvar: reagera på motståndarens anfall
  if (isAttack(op.act)) {
    const mv = MOVES[op.act];
    const id = m.frame - op.t;
    if (op.t >= lv.react && op.t < mv.start + mv.active && mem.seen !== id) {
      mem.seen = id;
      const opReach = getReaches().find(x => x.name === op.act)!.reach;
      if (dist < opReach + 10 && r() < lv.block) {
        const hold = mv.start + mv.active - op.t + 6;
        if (mv.zone === 'high' && r() < 0.35) { mem.bits = IN.D; mem.hold = hold; }
        else { mem.bits = away | (mv.zone === 'low' ? IN.D : 0); mem.hold = hold; }
        return mem.bits;
      }
    }
  }

  if (mem.hold > 0) {
    mem.hold--;
    // Knappar bara första bildrutan så att det räknas som ett tryck
    const b = mem.bits;
    mem.bits &= ~(IN.A | IN.B);
    return b;
  }

  const free = me.y === 0 && (me.act === 'idle' || me.act === 'walkF' || me.act === 'walkB' || me.act === 'crouch' || me.act === 'block' || me.act === 'crouchBlock');
  if (!free) return 0;

  const options = getReaches().filter(x => dist <= x.reach && dist >= x.reach - 22);

  // Straffa en motståndare som är i återhämtning eller ligger öppen
  const opOpen = isAttack(op.act) && op.t >= MOVES[op.act].start + MOVES[op.act].active;
  if (opOpen && options.length && r() < lv.punish * 0.25) {
    const o = options.sort((a, b) => MOVES[a.name].start - MOVES[b.name].start)[0];
    mem.bits = o.btn | dirBits(o.dir); mem.hold = 2;
    return mem.bits;
  }

  // Luftförsvar
  if (op.y > 6 && dist < 40 && r() < lv.punish * 0.2) {
    mem.bits = IN.A | IN.U; mem.hold = 2; return mem.bits;
  }

  if (options.length && r() < lv.aggro) {
    const o = options[Math.floor(r() * options.length)];
    mem.bits = o.btn | dirBits(o.dir); mem.hold = 2;
    return mem.bits;
  }

  // Rörelse
  if (dist > 34 && r() < 0.25) { mem.bits = toward; mem.hold = 6 + Math.floor(r() * 14); return mem.bits; }
  if (r() < 0.06) {
    if (dist > 48) { mem.bits = toward; mem.hold = 8 + Math.floor(r() * 20); }
    else if (dist < 26 && r() < 0.6) { mem.bits = away; mem.hold = 6 + Math.floor(r() * 12); }
    else if (r() < 0.15) { mem.bits = IN.U | (r() < 0.5 ? toward : 0); mem.hold = 3; }
    else if (r() < 0.5) { mem.bits = toward; mem.hold = 4 + Math.floor(r() * 10); }
    else { mem.bits = 0; mem.hold = 6 + Math.floor(r() * 16); }
    return mem.bits;
  }
  return dist > 40 ? toward : 0;
}
