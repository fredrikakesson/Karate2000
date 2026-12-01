// Deterministisk simulering. Samma tillstånd + samma input ger alltid samma resultat,
// vilket gör att den senare kan användas för rollback-nätspel.
import { POSES, Pose, PoseName, Skel, V, lerpPose, skeleton } from './pose';

export const W = 320;
export const H = 180;
export const GROUND = 162;
export const FPS = 60;
export const BOUT_SECONDS = 30;
export const WIN_HALVES = 4; // två hela poäng

export const IN = { L: 1, R: 2, U: 4, D: 8, A: 16, B: 32 } as const;

export type AttackName =
  | 'punchMid' | 'punchHigh' | 'punchLow' | 'lunge'
  | 'kickMid' | 'kickHigh' | 'sweep' | 'flyKick' | 'rearKick';
export type Act =
  | 'idle' | 'walkF' | 'walkB' | 'crouch' | 'block' | 'crouchBlock'
  | 'jump' | 'land' | 'hit' | 'fall' | 'win' | 'lose' | 'bow' | 'upright'
  | AttackName;

export type Zone = 'high' | 'mid' | 'low';

export interface MoveDef {
  name: string;          // visningsnamn
  start: number; active: number; rec: number;
  wind: PoseName; strike: PoseName; base?: PoseName;
  limb: 'fh' | 'ff' | 'bf';
  zone: Zone;
  value: 1 | 2;          // 1 = halv poäng, 2 = hel poäng
  score: number;
  step?: number;         // förflyttning framåt per bildruta under uppstart
  air?: boolean;
  knockdown?: boolean;
}

export const MOVES: Record<AttackName, MoveDef> = {
  punchMid:  { name: 'Rakt slag',     start: 5,  active: 4, rec: 10, wind: 'punchWind',    strike: 'punchMid',  limb: 'fh', zone: 'mid',  value: 1, score: 200 },
  punchHigh: { name: 'Högt slag',     start: 6,  active: 4, rec: 12, wind: 'punchWind',    strike: 'punchHigh', limb: 'fh', zone: 'high', value: 1, score: 300 },
  punchLow:  { name: 'Lågt slag',     start: 5,  active: 4, rec: 12, wind: 'punchLowWind', strike: 'punchLow',  limb: 'fh', zone: 'mid',  value: 1, score: 200, base: 'crouch' },
  lunge:     { name: 'Utfallsslag',   start: 12, active: 5, rec: 18, wind: 'lungeWind',    strike: 'lunge',     limb: 'fh', zone: 'high', value: 2, score: 800, step: 2.2 },
  kickMid:   { name: 'Framspark',     start: 8,  active: 5, rec: 14, wind: 'kickMidWind',  strike: 'kickMid',   limb: 'ff', zone: 'mid',  value: 1, score: 400 },
  kickHigh:  { name: 'Hög spark',     start: 12, active: 5, rec: 18, wind: 'kickHighWind', strike: 'kickHigh',  limb: 'ff', zone: 'high', value: 2, score: 1000 },
  sweep:     { name: 'Svep',          start: 10, active: 6, rec: 20, wind: 'sweepWind',    strike: 'sweep',     limb: 'ff', zone: 'low',  value: 2, score: 800, base: 'crouch', knockdown: true },
  flyKick:   { name: 'Flygande spark', start: 6, active: 16, rec: 0, wind: 'jump',         strike: 'flyKick',   limb: 'ff', zone: 'high', value: 2, score: 1200, air: true },
  rearKick:  { name: 'Rundspark',     start: 14, active: 5, rec: 20, wind: 'rearWind',     strike: 'rearKick',  limb: 'bf', zone: 'high', value: 2, score: 1000 },
};

export const isAttack = (a: Act): a is AttackName => a in MOVES;

export interface Fighter {
  x: number; y: number;      // y = höjd över marken (positiv uppåt)
  vx: number; vy: number;
  face: 1 | -1;
  act: Act; t: number;
  hitDone: boolean;
  stun: number;
  input: number; prevInput: number;
  bufBtn: number; bufT: number;
  halves: number;
  score: number;
}

export type Phase = 'intro' | 'fight' | 'point' | 'timeup' | 'over';

export interface SimEvent { kind: 'swing' | 'hit' | 'block' | 'point' | 'start' | 'win' | 'jump' | 'land'; x?: number; y?: number; side?: number; value?: number; }

export interface Match {
  frame: number;
  phase: Phase;
  pt: number;
  clock: number;          // bildrutor kvar
  suddenDeath: boolean;
  hitstop: number;
  f: [Fighter, Fighter];
  msg: string;
  sub: string;
  winner: -1 | 0 | 1;
  events: SimEvent[];
}

function newFighter(side: 0 | 1, halves = 0, score = 0): Fighter {
  return {
    x: side === 0 ? 110 : 210, y: 0, vx: 0, vy: 0,
    face: side === 0 ? 1 : -1, act: 'bow', t: 0, hitDone: false, stun: 0,
    input: 0, prevInput: 0, bufBtn: 0, bufT: 0, halves, score,
  };
}

export function newMatch(scores: [number, number] = [0, 0]): Match {
  return {
    frame: 0, phase: 'intro', pt: 0, clock: BOUT_SECONDS * FPS, suddenDeath: false, hitstop: 0,
    f: [newFighter(0, 0, scores[0]), newFighter(1, 0, scores[1])],
    msg: '', sub: '', winner: -1, events: [],
  };
}

export function cloneMatch(m: Match): Match {
  return { ...m, f: [{ ...m.f[0] }, { ...m.f[1] }], events: [] };
}

// ---------- Poser ----------

export function poseOf(f: Fighter): Pose {
  const P = POSES;
  if (isAttack(f.act)) {
    const m = MOVES[f.act];
    const base = P[m.base ?? 'stance'];
    if (f.t < m.start) {
      const s = f.t / m.start;
      return s < 0.6 ? lerpPose(base, P[m.wind], s / 0.6) : lerpPose(P[m.wind], P[m.strike], (s - 0.6) / 0.4);
    }
    if (f.t < m.start + m.active) return P[m.strike];
    return lerpPose(P[m.strike], base, (f.t - m.start - m.active) / Math.max(1, m.rec));
  }
  switch (f.act) {
    case 'walkF': case 'walkB': {
      const ph = Math.floor(f.t / 8) % 4;
      return ph === 0 ? P.walk1 : ph === 1 ? P.stance : ph === 2 ? P.walk2 : P.stance;
    }
    case 'crouch': return lerpPose(P.stance, P.crouch, f.t / 4);
    case 'block': return P.block;
    case 'crouchBlock': return P.crouchBlock;
    case 'jump': return P.jump;
    case 'land': return lerpPose(P.crouch, P.stance, f.t / 8);
    case 'hit': return f.t < 20 ? P.hit : lerpPose(P.hit, P.stance, (f.t - 20) / 15);
    case 'fall': return f.t < 6 ? lerpPose(P.hit, P.fall, f.t / 6) : f.t < 70 ? P.fall : lerpPose(P.fall, P.stance, (f.t - 70) / 20);
    case 'win': return lerpPose(P.upright, P.win, f.t / 12);
    case 'lose': return lerpPose(P.stance, P.lose, f.t / 20);
    case 'bow': return f.t < 25 ? lerpPose(P.upright, P.bow, f.t / 12) : lerpPose(P.bow, P.stance, (f.t - 25) / 15);
    case 'upright': return P.upright;
    default: return P.stance;
  }
}

/** Skelett i världskoordinater (y nedåt, skärm). */
export function worldSkel(f: Fighter): Skel {
  const s = skeleton(poseOf(f));
  const tx = (v: V): V => ({ x: f.x + v.x * f.face, y: GROUND - f.y + v.y });
  return {
    hip: tx(s.hip), neck: tx(s.neck), head: tx(s.head),
    fe: tx(s.fe), fh: tx(s.fh), be: tx(s.be), bh: tx(s.bh),
    fk: tx(s.fk), ff: tx(s.ff), bk: tx(s.bk), bf: tx(s.bf),
  };
}

const mid = (a: V, b: V): V => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

export function hurtCircles(s: Skel): { p: V; r: number }[] {
  return [
    { p: s.head, r: 6 }, { p: s.neck, r: 5 }, { p: mid(s.neck, s.hip), r: 6 }, { p: s.hip, r: 6 },
    { p: s.fk, r: 4 }, { p: s.bk, r: 4 },
    { p: mid(s.fk, s.ff), r: 3 }, { p: mid(s.bk, s.bf), r: 3 },
    { p: s.ff, r: 3 }, { p: s.bf, r: 3 },
  ];
}

// ---------- Steg ----------

const ACTIONABLE: Act[] = ['idle', 'walkF', 'walkB', 'crouch', 'block', 'crouchBlock'];
const GRAV = 0.24;

function pickAttack(f: Fighter, btn: number, fwd: boolean, back: boolean, up: boolean, down: boolean): AttackName {
  if (btn & IN.A) {
    if (down) return 'punchLow';
    if (up) return 'punchHigh';
    if (fwd) return 'lunge';
    return 'punchMid';
  }
  if (down) return 'sweep';
  if (up) return 'kickHigh';
  if (fwd) return 'flyKick';
  if (back) return 'rearKick';
  void f;
  return 'kickMid';
}

function setAct(f: Fighter, a: Act) { f.act = a; f.t = 0; f.hitDone = false; }

function stepFighter(m: Match, f: Fighter, o: Fighter, side: number, control: boolean) {
  const inp = control ? f.input : 0;
  const fwd = f.face === 1 ? !!(inp & IN.R) : !!(inp & IN.L);
  const back = f.face === 1 ? !!(inp & IN.L) : !!(inp & IN.R);
  const up = !!(inp & IN.U), down = !!(inp & IN.D);
  const pressed = control ? (f.input & ~f.prevInput) & (IN.A | IN.B) : 0;
  if (pressed) { f.bufBtn = pressed; f.bufT = 8; }
  else if (f.bufT > 0 && --f.bufT === 0) f.bufBtn = 0;

  f.t++;
  if (f.stun > 0) f.stun--;

  // Avsluta tidsbegränsade tillstånd
  if (isAttack(f.act)) {
    const mv = MOVES[f.act];
    if (mv.step && f.t < mv.start + mv.active) f.x += mv.step * f.face;
    if (!mv.air && f.t >= mv.start + mv.active + mv.rec) setAct(f, 'idle');
    if (f.t === mv.start) m.events.push({ kind: 'swing', side });
  } else if (f.act === 'land' && f.t >= 8) setAct(f, 'idle');
  else if (f.act === 'hit' && f.t >= 35) setAct(f, 'idle');
  else if (f.act === 'fall' && f.t >= 90) setAct(f, 'idle');
  else if (f.act === 'bow' && f.t >= 40) setAct(f, 'idle');
  else if (f.act === 'upright' && f.t >= 30) setAct(f, 'idle');
  else if ((f.act === 'block' || f.act === 'crouchBlock') && f.stun === 0 && !back) setAct(f, 'idle');

  const grounded = f.y <= 0 && f.vy === 0;

  // Luftattack: tryck spark under hopp
  if (control && f.act === 'jump' && (f.bufBtn & IN.B)) {
    setAct(f, 'flyKick'); f.t = MOVES.flyKick.start; f.bufBtn = 0; f.bufT = 0;
    m.events.push({ kind: 'swing', side });
  }

  if (control && grounded && ACTIONABLE.includes(f.act) && f.stun === 0) {
    if (f.bufBtn) {
      const a = pickAttack(f, f.bufBtn, fwd, back, up, down);
      f.bufBtn = 0; f.bufT = 0;
      setAct(f, a);
      f.vx = 0;
      if (a === 'flyKick') { f.vy = 3.6; f.vx = 2.0 * f.face; m.events.push({ kind: 'jump', side }); }
    } else if (up) {
      setAct(f, 'jump');
      f.vy = 4.3;
      f.vx = fwd ? 1.5 * f.face : back ? -1.5 * f.face : 0;
      m.events.push({ kind: 'jump', side });
    } else {
      const oAttacking = isAttack(o.act) && o.t < MOVES[o.act].start + MOVES[o.act].active && Math.abs(o.x - f.x) < 70;
      let next: Act;
      if (down) next = back ? 'crouchBlock' : 'crouch';
      else if (back && oAttacking) next = 'block';
      else if (back) next = 'walkB';
      else if (fwd) next = 'walkF';
      else next = 'idle';
      if (next !== f.act) {
        const keepT = (next === 'walkF' || next === 'walkB') && (f.act === 'walkF' || f.act === 'walkB');
        const t = f.t;
        setAct(f, next);
        if (keepT) f.t = t;
      }
      f.vx = next === 'walkF' ? 1.0 * f.face : next === 'walkB' ? -0.8 * f.face : 0;
    }
  } else if (grounded && !isAttack(f.act) && f.act !== 'hit' && f.act !== 'fall') {
    f.vx = 0;
  }

  // Fysik
  f.x += f.vx;
  if (!grounded || f.vy > 0) {
    f.y += f.vy;
    f.vy -= GRAV;
    if (f.y <= 0) {
      f.y = 0; f.vy = 0; f.vx = 0;
      if (f.act === 'jump' || f.act === 'flyKick') { setAct(f, 'land'); m.events.push({ kind: 'land', side }); }
    }
  } else if (f.act === 'hit' || f.act === 'fall') {
    f.vx *= 0.85;
    if (Math.abs(f.vx) < 0.05) f.vx = 0;
  }
  f.prevInput = f.input;
}

function resolveSeparation(m: Match) {
  const [a, b] = m.f;
  for (const f of m.f) f.x = Math.max(16, Math.min(W - 16, f.x));
  if (a.y < 14 && b.y < 14) {
    const d = b.x - a.x;
    const min = 18;
    if (Math.abs(d) < min) {
      const dir = d === 0 ? (a.face === 1 ? 1 : -1) : Math.sign(d);
      const push = (min - Math.abs(d)) / 2;
      a.x -= push * dir; b.x += push * dir;
      for (const f of m.f) f.x = Math.max(16, Math.min(W - 16, f.x));
    }
  }
  // Vänd mot motståndaren när man står fritt
  for (let i = 0; i < 2; i++) {
    const f = m.f[i], o = m.f[1 - i];
    if (f.y === 0 && (f.act === 'idle' || f.act === 'walkF' || f.act === 'walkB' || f.act === 'crouch' || f.act === 'land')) {
      const want = o.x >= f.x ? 1 : -1;
      if (want !== f.face) f.face = want;
    }
  }
}

interface HitResult { attacker: number; blocked: boolean; at: V; }

function checkHit(m: Match, ai: number): HitResult | null {
  const a = m.f[ai], d = m.f[1 - ai];
  if (!isAttack(a.act) || a.hitDone) return null;
  const mv = MOVES[a.act];
  if (a.t < mv.start || a.t >= mv.start + mv.active) return null;
  if (d.act === 'fall') return null;
  const as = worldSkel(a);
  const p = as[mv.limb];
  const hit = hurtCircles(worldSkel(d)).some(c => (c.p.x - p.x) ** 2 + (c.p.y - p.y) ** 2 <= (c.r + 3) ** 2);
  if (!hit) return null;
  const dBack = d.face === 1 ? !!(d.input & IN.L) : !!(d.input & IN.R);
  const dDown = !!(d.input & IN.D);
  const canBlock = d.y === 0 && dBack && (ACTIONABLE.includes(d.act) || d.stun > 0);
  let blocked = false;
  if (canBlock) {
    if (dDown) blocked = mv.zone === 'low' || mv.zone === 'mid';
    else blocked = mv.zone === 'high' || mv.zone === 'mid';
  }
  return { attacker: ai, blocked, at: p };
}

export function step(m: Match, inputs: [number, number]) {
  m.events = [];
  m.frame++;
  m.f[0].input = inputs[0];
  m.f[1].input = inputs[1];
  if (m.hitstop > 0) { m.hitstop--; m.f[0].prevInput = inputs[0]; m.f[1].prevInput = inputs[1]; return; }

  const control = m.phase === 'fight';
  stepFighter(m, m.f[0], m.f[1], 0, control);
  stepFighter(m, m.f[1], m.f[0], 1, control);
  resolveSeparation(m);
  m.pt++;

  switch (m.phase) {
    case 'intro': {
      m.msg = m.pt < 50 ? 'REI' : m.pt < 90 ? 'KLARA' : 'BÖRJA!';
      // Vid avgörande poäng (lika när tiden gick ut) visas det under hela starten
      m.sub = m.suddenDeath ? 'AVGÖRANDE POÄNG' : '';
      if (m.pt === 90) m.events.push({ kind: 'start' });
      if (m.pt >= 110) { m.phase = 'fight'; m.pt = 0; m.msg = ''; m.sub = m.suddenDeath ? 'AVGÖRANDE POÄNG' : ''; }
      break;
    }
    case 'fight': {
      if (!m.suddenDeath) m.clock--;
      const h0 = checkHit(m, 0), h1 = checkHit(m, 1);
      const hits = [h0, h1].filter((h): h is HitResult => !!h);
      const clean = hits.filter(h => !h.blocked);
      for (const h of hits.filter(h => h.blocked)) {
        const a = m.f[h.attacker], d = m.f[1 - h.attacker];
        a.hitDone = true;
        d.stun = 14;
        setAct(d, d.input & IN.D ? 'crouchBlock' : 'block');
        d.stun = 14;
        d.vx = 0; d.x -= 3 * d.face; a.x -= 2 * a.face;
        d.score += 100;
        m.events.push({ kind: 'block', x: h.at.x, y: h.at.y, side: 1 - h.attacker });
      }
      if (clean.length === 2) {
        // Samtidiga träffar: ingen poäng, båda studsar isär
        for (const h of clean) {
          const a = m.f[h.attacker];
          a.hitDone = true;
          setAct(m.f[1 - h.attacker], 'hit');
          m.f[1 - h.attacker].vx = -1.5 * m.f[1 - h.attacker].face;
          m.events.push({ kind: 'block', x: h.at.x, y: h.at.y });
        }
        m.msg = 'SAMTIDIGT'; m.sub = 'INGEN POÄNG';
        m.phase = 'point'; m.pt = 0; m.hitstop = 8;
      } else if (clean.length === 1) {
        const h = clean[0];
        const a = m.f[h.attacker], d = m.f[1 - h.attacker];
        const mv = MOVES[a.act as AttackName];
        a.hitDone = true;
        const down = mv.knockdown || mv.value === 2;
        setAct(d, down ? 'fall' : 'hit');
        d.vy = 0; d.y = 0;
        d.vx = (down ? -2.2 : -1.6) * d.face;
        a.halves += mv.value;
        a.score += mv.score;
        m.hitstop = mv.value === 2 ? 14 : 8;
        m.events.push({ kind: 'hit', x: h.at.x, y: h.at.y, side: h.attacker, value: mv.value });
        m.msg = mv.value === 2 ? 'POÄNG!' : 'HALV POÄNG';
        m.sub = mv.name.toUpperCase();
        m.phase = 'point'; m.pt = 0;
      } else if (!m.suddenDeath && m.clock <= 0) {
        // Under avgörande poäng står klockan still, så tiden kan inte gå ut igen
        m.clock = 0;
        m.phase = 'timeup'; m.pt = 0;
        m.msg = 'TIDEN UTE'; m.sub = '';
      }
      break;
    }
    case 'point': {
      if (m.pt === 20) m.events.push({ kind: 'point' });
      if (m.pt >= 110) {
        const w = m.f.findIndex(f => f.halves >= WIN_HALVES);
        if (w >= 0 || m.suddenDeath && m.f[0].halves !== m.f[1].halves) finish(m, w >= 0 ? w : (m.f[0].halves > m.f[1].halves ? 0 : 1));
        else resetPositions(m);
      }
      break;
    }
    case 'timeup': {
      if (m.pt >= 80) {
        const [a, b] = m.f;
        if (a.halves !== b.halves) finish(m, a.halves > b.halves ? 0 : 1);
        else { m.suddenDeath = true; resetPositions(m); }
      }
      break;
    }
    case 'over': break;
  }
}

function resetPositions(m: Match) {
  const s: [number, number] = [m.f[0].score, m.f[1].score];
  const h: [number, number] = [m.f[0].halves, m.f[1].halves];
  m.f = [newFighter(0, h[0], s[0]), newFighter(1, h[1], s[1])];
  for (const f of m.f) setAct(f, 'upright');
  m.phase = 'intro'; m.pt = 50; m.msg = 'KLARA';
}

function finish(m: Match, w: number) {
  m.phase = 'over'; m.pt = 0;
  m.winner = w as 0 | 1;
  const wf = m.f[w], lf = m.f[1 - w];
  if (!m.suddenDeath) wf.score += Math.floor(m.clock / FPS) * 50;
  setAct(wf, 'win'); setAct(lf, 'lose');
  wf.vx = lf.vx = 0;
  m.msg = w === 0 ? 'SPELARE 1 VINNER' : 'SPELARE 2 VINNER';
  m.sub = '';
  m.events.push({ kind: 'win', side: w });
}
