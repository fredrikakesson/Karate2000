// Skelettposer för fighterna. Allt är definierat för en fighter som tittar åt höger.
// Vinklar i grader: 0 = rakt ned, 90 = framåt, 180 = rakt upp, -90 = bakåt.
// Lokala koordinater: x framåt, y nedåt, origo på marken under fighterns mitt.

export interface Pose {
  hx: number;      // höftens x-förskjutning
  hy?: number;     // höftens höjd över marken (utelämnas = räknas fram så fötterna når marken)
  tor: number;     // bålens vinkel (höft -> nacke)
  fa1: number; fa2: number; // främre arm: överarm, underarm
  ba1: number; ba2: number; // bakre arm
  fl1: number; fl2: number; // främre ben: lår, smalben
  bl1: number; bl2: number; // bakre ben
}

export const LEN = { tor: 19, head: 5, ua: 10, fa: 10, th: 13, sh: 14 };

// Avrundad trigonometri så att simuleringen blir identisk i alla webbläsare (viktigt för nätspel).
const SIN = new Float64Array(3600);
for (let i = 0; i < 3600; i++) SIN[i] = Math.round(Math.sin((i / 10) * Math.PI / 180) * 1e6) / 1e6;
function idx(a: number): number {
  let i = Math.round(a * 10) % 3600;
  if (i < 0) i += 3600;
  return i;
}
export const sinD = (a: number) => SIN[idx(a)];
export const cosD = (a: number) => SIN[idx(a + 90)];

export interface V { x: number; y: number; }
export interface Skel {
  hip: V; neck: V; head: V;
  fe: V; fh: V; be: V; bh: V;
  fk: V; ff: V; bk: V; bf: V;
}

function seg(from: V, ang: number, len: number): V {
  return { x: from.x + sinD(ang) * len, y: from.y + cosD(ang) * len };
}

export function hipHeight(p: Pose): number {
  if (p.hy !== undefined) return p.hy;
  const f = LEN.th * cosD(p.fl1) + LEN.sh * cosD(p.fl2);
  const b = LEN.th * cosD(p.bl1) + LEN.sh * cosD(p.bl2);
  return Math.max(f, b) + 1;
}

export function skeleton(p: Pose): Skel {
  const hip = { x: p.hx, y: -hipHeight(p) };
  const neck = seg(hip, p.tor, LEN.tor);
  const head = seg(neck, p.tor, LEN.head + 1);
  const fe = seg(neck, p.fa1, LEN.ua);
  const fh = seg(fe, p.fa2, LEN.fa);
  const be = seg(neck, p.ba1, LEN.ua);
  const bh = seg(be, p.ba2, LEN.fa);
  const fk = seg(hip, p.fl1, LEN.th);
  const ff = seg(fk, p.fl2, LEN.sh);
  const bk = seg(hip, p.bl1, LEN.th);
  const bf = seg(bk, p.bl2, LEN.sh);
  return { hip, neck, head, fe, fh, be, bh, fk, ff, bk, bf };
}

const KEYS = ['hx', 'tor', 'fa1', 'fa2', 'ba1', 'ba2', 'fl1', 'fl2', 'bl1', 'bl2'] as const;

export function lerpPose(a: Pose, b: Pose, t: number): Pose {
  const tt = t < 0 ? 0 : t > 1 ? 1 : t;
  const out = { hy: hipHeight(a) + (hipHeight(b) - hipHeight(a)) * tt } as Pose;
  for (const k of KEYS) out[k] = a[k] + (b[k] - a[k]) * tt;
  return out;
}

const P = (o: Pose) => o;

const GUARD = { fa1: 45, fa2: 125, ba1: 25, ba2: 140 };
const STANCE_LEGS = { fl1: 28, fl2: 8, bl1: -22, bl2: -12 };

export const POSES = {
  stance: P({ hx: 0, tor: 172, ...GUARD, ...STANCE_LEGS }),
  walk1: P({ hx: 0, tor: 172, ...GUARD, fl1: 16, fl2: 0, bl1: -12, bl2: -22 }),
  walk2: P({ hx: 0, tor: 172, ...GUARD, fl1: 34, fl2: 16, bl1: -30, bl2: -6 }),
  crouch: P({ hx: 0, tor: 160, fa1: 50, fa2: 115, ba1: 30, ba2: 130, fl1: 70, fl2: -10, bl1: 0, bl2: -70 }),
  block: P({ hx: -2, tor: 180, fa1: 30, fa2: 170, ba1: 40, ba2: 150, fl1: 22, fl2: 6, bl1: -26, bl2: -14 }),
  crouchBlock: P({ hx: -1, tor: 165, fa1: 60, fa2: 15, ba1: 40, ba2: 140, fl1: 70, fl2: -10, bl1: 0, bl2: -70 }),
  jump: P({ hx: 0, hy: 30, tor: 175, ...GUARD, fl1: 80, fl2: -20, bl1: 55, bl2: -45 }),

  // Slag
  punchWind: P({ hx: -1, tor: 178, fa1: 20, fa2: 70, ba1: 30, ba2: 130, ...STANCE_LEGS }),
  punchMid: P({ hx: 2, tor: 165, fa1: 62, fa2: 76, ba1: 10, ba2: 150, fl1: 35, fl2: 15, bl1: -30, bl2: -15 }),
  punchHigh: P({ hx: 2, tor: 165, fa1: 95, fa2: 98, ba1: 10, ba2: 150, fl1: 35, fl2: 15, bl1: -30, bl2: -15 }),
  punchLowWind: P({ hx: 0, tor: 160, fa1: 20, fa2: 70, ba1: 30, ba2: 130, fl1: 70, fl2: -10, bl1: 0, bl2: -70 }),
  punchLow: P({ hx: 2, tor: 150, fa1: 78, fa2: 84, ba1: 10, ba2: 150, fl1: 70, fl2: -10, bl1: 0, bl2: -70 }),
  lungeWind: P({ hx: -2, tor: 178, fa1: 15, fa2: 60, ba1: 30, ba2: 130, fl1: 35, fl2: 10, bl1: -25, bl2: -15 }),
  lunge: P({ hx: 4, tor: 158, fa1: 96, fa2: 96, ba1: 0, ba2: 150, fl1: 55, fl2: 30, bl1: -48, bl2: -42 }),

  // Sparkar
  kickMidWind: P({ hx: -1, tor: 182, ...GUARD, fl1: 100, fl2: 10, bl1: -8, bl2: -4 }),
  kickMid: P({ hx: -2, tor: 196, ...GUARD, fl1: 94, fl2: 90, bl1: -8, bl2: -4 }),
  kickHighWind: P({ hx: -2, tor: 190, ...GUARD, fl1: 115, fl2: 25, bl1: -10, bl2: -5 }),
  kickHigh: P({ hx: -4, tor: 212, fa1: 20, fa2: 100, ba1: -20, ba2: 60, fl1: 138, fl2: 118, bl1: -12, bl2: -6 }),
  sweepWind: P({ hx: 0, tor: 160, ...GUARD, fl1: 30, fl2: -30, bl1: -10, bl2: -95 }),
  sweep: P({ hx: 0, tor: 148, fa1: 10, fa2: 60, ba1: -30, ba2: 10, fl1: 72, fl2: 84, bl1: -10, bl2: -95 }),
  flyKick: P({ hx: 0, hy: 30, tor: 202, fa1: 20, fa2: 110, ba1: -30, ba2: 40, fl1: 96, fl2: 92, bl1: 40, bl2: -60 }),
  rearWind: P({ hx: -2, tor: 195, ...GUARD, fl1: 5, fl2: 0, bl1: 60, bl2: -20 }),
  rearKick: P({ hx: -4, tor: 218, fa1: 10, fa2: 80, ba1: -40, ba2: 40, fl1: -4, fl2: 2, bl1: 128, bl2: 112 }),

  // Reaktioner
  hit: P({ hx: -3, tor: 205, fa1: -20, fa2: -50, ba1: -10, ba2: -30, ...STANCE_LEGS }),
  fall: P({ hx: -6, hy: 5, tor: 262, fa1: -100, fa2: -120, ba1: -80, ba2: -110, fl1: 80, fl2: 95, bl1: 70, bl2: 90 }),
  win: P({ hx: 0, tor: 180, fa1: 165, fa2: 175, ba1: 150, ba2: 172, fl1: 10, fl2: 0, bl1: -10, bl2: 0 }),
  lose: P({ hx: 0, tor: 160, fa1: 8, fa2: 4, ba1: 4, ba2: 2, fl1: 6, fl2: 0, bl1: -6, bl2: 0 }),
  bow: P({ hx: 0, tor: 125, fa1: 5, fa2: 0, ba1: 0, ba2: 0, fl1: 4, fl2: 0, bl1: -4, bl2: 0 }),
  upright: P({ hx: 0, tor: 180, fa1: 5, fa2: 0, ba1: 0, ba2: 0, fl1: 4, fl2: 0, bl1: -4, bl2: 0 }),
};
export type PoseName = keyof typeof POSES;
