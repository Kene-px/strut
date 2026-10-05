import { JOINTS, type JointName } from "./avatar";
import type { PoseName } from "./types";

export type Rot = [number, number, number];
export type JointMap = Record<JointName, Rot>;
export interface PoseFrame {
  j: JointMap;
  ry: number;
  y: number;
  x: number;
}

type Partial3 = Partial<Record<JointName, Rot>>;

const HAND_HIP_L: Partial3 = { uaL: [0.02, 0, 0.8], elL: [-0.55, 0, -1.9], haL: [0, 0, 0.3] };
const HAND_HIP_R: Partial3 = { uaR: [0.02, 0, -0.8], elR: [-0.55, 0, 1.9], haR: [0, 0, -0.3] };
const RELAX: Partial3 = { uaL: [0.02, 0, 0.13], uaR: [0.02, 0, -0.13], elL: [-0.14, 0, 0], elR: [-0.14, 0, 0] };

interface PoseDef {
  label: string;
  desc: string;
  j: Partial3;
  ry?: number;
  y?: number;
  spin?: boolean;
  anim?: (j: JointMap, t: number) => void;
}

export const POSES: Record<PoseName, PoseDef> = {
  relaxed: { label: "Relaxed", desc: "Neutral, arms loose", j: { ...RELAX } },
  contrapposto: {
    label: "Contrapposto",
    desc: "Weight on one hip",
    y: -0.006,
    j: { ...RELAX, ...HAND_HIP_R, hips: [0, 0.08, 0.05], spine: [0, -0.06, -0.06], head: [-0.02, 0.12, 0.05], thL: [-0.14, 0.05, 0.03], knL: [0.34, 0, 0], anL: [-0.18, 0, 0], thR: [0, 0, -0.04], anR: [0, 0, 0.04] },
  },
  handhip: {
    label: "Hand on hip",
    desc: "Classic editorial",
    j: { ...RELAX, ...HAND_HIP_L, hips: [0, -0.05, -0.05], spine: [0, 0.04, 0.05], head: [0, -0.18, -0.05], thR: [-0.1, -0.1, -0.04], knR: [0.2, 0, 0], anR: [-0.1, 0, 0] },
  },
  power: {
    label: "Power stance",
    desc: "Feet wide, both hands",
    y: -0.014,
    j: { ...HAND_HIP_L, ...HAND_HIP_R, spine: [-0.06, 0, 0], head: [-0.06, 0, 0], thL: [0, 0, 0.17], thR: [0, 0, -0.17], anL: [0, 0, -0.17], anR: [0, 0, 0.17] },
  },
  over: {
    label: "Over the shoulder",
    desc: "Turn away, look back",
    ry: 2.5,
    j: { ...RELAX, ...HAND_HIP_R, hips: [0, 0, 0.04], spine: [0, -0.45, 0.02], neck: [0, -0.45, 0], head: [0.05, -0.55, 0.06], thL: [-0.12, 0, 0], knL: [0.3, 0, 0], anL: [-0.15, 0, 0] },
  },
  wave: {
    label: "Wave",
    desc: "Say hi to the crowd",
    j: { ...RELAX, uaR: [0, 0, -1.5], elR: [0, 0, -1.45], haR: [0, 0, 0], head: [0, -0.1, -0.06], hips: [0, 0, 0.03] },
    anim: (j, t) => {
      j.elR[2] = -1.45 + Math.sin(t * 7) * 0.35;
    },
  },
  spin: { label: "Turntable", desc: "Slow 360° to check fit", j: { ...RELAX }, spin: true },
};

export const POSE_ORDER: PoseName[] = ["contrapposto", "handhip", "power", "over", "wave", "relaxed", "spin"];
export const END_POSES: PoseName[] = ["handhip", "power", "over", "contrapposto"];

export function emptyFrame(): PoseFrame {
  const j = {} as JointMap;
  for (const n of JOINTS) j[n] = [0, 0, 0];
  return { j, ry: 0, y: 0, x: 0 };
}

export function poseFrame(name: PoseName, t: number): PoseFrame {
  const p = POSES[name];
  const out = emptyFrame();
  out.ry = p.ry ?? 0;
  out.y = p.y ?? 0;
  for (const n of JOINTS) {
    const r = p.j[n];
    if (r) out.j[n] = [r[0], r[1], r[2]];
  }
  p.anim?.(out.j, t);
  const br = Math.sin(t * 1.6) * 0.012; // breathing
  out.j.spine[0] += br;
  out.j.head[0] -= br * 0.6;
  out.j.uaL[2] += br * 0.5;
  out.j.uaR[2] -= br * 0.5;
  return out;
}

/** Runway walk cycle. ph = phase in radians, amp = stride amount, sway = hip attitude. */
export function walkFrame(ph: number, amp: number, sway: number): PoseFrame {
  const s = Math.sin(ph);
  const c = Math.cos(ph);
  const out = emptyFrame();
  const J = out.j;
  J.thL = [-0.44 * s * amp, 0, -0.04 * sway];
  J.thR = [0.44 * s * amp, 0, 0.04 * sway];
  J.knL = [(0.06 + 0.75 * Math.max(0, c)) * amp, 0, 0];
  J.knR = [(0.06 + 0.75 * Math.max(0, -c)) * amp, 0, 0];
  J.anL = [(-0.12 * s - 0.15 * Math.max(0, -s)) * amp, 0, 0.04 * sway];
  J.anR = [(0.12 * s - 0.15 * Math.max(0, s)) * amp, 0, -0.04 * sway];
  J.uaL = [0.32 * s * amp, 0, 0.12];
  J.uaR = [-0.32 * s * amp, 0, -0.12];
  J.elL = [-0.25 - 0.2 * Math.max(0, -s) * amp, 0, 0];
  J.elR = [-0.25 - 0.2 * Math.max(0, s) * amp, 0, 0];
  J.hips = [0.02, 0.16 * s * sway * amp, 0.08 * s * sway * amp];
  J.spine = [-0.03, -0.2 * s * sway * amp, -0.07 * s * sway * amp];
  J.neck = [0, 0.02 * s * amp, 0.02 * s * sway];
  J.head = [-0.02, 0.02 * s * amp, 0.03 * s * sway * amp];
  J.shL = [0, 0, -0.04 * s * sway];
  J.shR = [0, 0, -0.04 * s * sway];
  out.y = -0.02 * Math.abs(s) * amp;
  out.x = 0.03 * s * sway * amp;
  return out;
}
