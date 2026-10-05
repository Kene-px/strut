import * as THREE from "three";
import { clamp, lerp } from "@/lib/utils";
import { FabricLibrary, TILE } from "./fabric";
import type { Body, Item, Slot } from "./types";

/* ---------- geometry helpers ---------- */
type P = [number, number]; // [radius, y]

function resample(pts: P[], n: number): { pts: P[]; length: number } {
  const L = [0];
  for (let i = 1; i < pts.length; i++) L.push(L[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const total = L[L.length - 1] || 1;
  const out: P[] = [];
  let k = 0;
  for (let s = 0; s < n; s++) {
    const t = (s / (n - 1)) * total;
    while (k < L.length - 2 && L[k + 1] < t) k++;
    const seg = L[k + 1] - L[k] || 1;
    const f = clamp((t - L[k]) / seg, 0, 1);
    out.push([lerp(pts[k][0], pts[k + 1][0], f), lerp(pts[k][1], pts[k + 1][1], f)]);
  }
  return { pts: out, length: total };
}

interface LatheInfo {
  length: number;
  avgR: number;
}

function lathe(pts: P[], seg = 36, n = 34): THREE.LatheGeometry {
  const r = resample(pts, n);
  const g = new THREE.LatheGeometry(
    r.pts.map((p) => new THREE.Vector2(Math.max(p[0], 0.0005), p[1])),
    seg,
  );
  g.computeVertexNormals();
  const info: LatheInfo = { length: r.length, avgR: r.pts.reduce((a, p) => a + p[0], 0) / r.pts.length };
  g.userData = info;
  return g;
}

interface TaperOpts {
  cap0?: number;
  cap1?: number;
  open0?: boolean;
  open1?: boolean;
  mid?: P[];
}

/** Tapered capsule profile hanging from a joint at y=0 down to y=-len (bottom to top order). */
function taperPts(r0: number, r1: number, len: number, o: TaperOpts = {}): P[] {
  const n = 8;
  const cap0 = o.cap0 ?? 1;
  const cap1 = o.cap1 ?? 1;
  const pts: P[] = [];
  if (o.open1) pts.push([r1, -len]);
  else
    for (let i = 0; i <= n; i++) {
      const a = ((i / n) * Math.PI) / 2;
      pts.push([r1 * Math.sin(a), -len - r1 * cap1 * Math.cos(a)]);
    }
  if (o.mid) pts.push(...o.mid);
  if (o.open0) pts.push([r0, 0]);
  else
    for (let i = 0; i <= n; i++) {
      const a = Math.PI / 2 + ((i / n) * Math.PI) / 2;
      pts.push([r0 * Math.sin(a), -r0 * cap0 * Math.cos(a)]);
    }
  return pts;
}

function interpR(pts: P[], y: number): number {
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i];
    if (a[1] <= y && b[1] >= y) return lerp(a[0], b[0], (y - a[1]) / (b[1] - a[1] || 1));
  }
  return pts[pts.length - 1][0];
}

/** Keep the part of a profile above y, leaving it open at y */
function cutBelow(pts: P[], y: number): P[] {
  return [[interpR(pts, y), y], ...pts.filter((p) => p[1] > y)];
}

/* ---------- body ---------- */
export interface Dims {
  H: number;
  ankleH: number;
  legLen: number;
  thigh: number;
  shin: number;
  waistY: number;
  upper: number;
  rh: number;
  rw: number;
  rc: number;
  sh: number;
  ua: number;
  fa: number;
  hand: number;
  headR: number;
  neckLen: number;
  neckR: number;
  thR0: number;
  depthL: number;
  depthU: number;
}

export function dims(b: Body): Dims {
  const H = b.height / 100;
  const ankleH = 0.045 * H;
  const legLen = b.leg * H;
  const neckBase = 0.818 * H;
  const torso = neckBase - legLen;
  const waistY = torso * 0.33;
  return {
    H,
    ankleH,
    legLen,
    thigh: (legLen - ankleH) * 0.52,
    shin: (legLen - ankleH) * 0.48,
    waistY,
    upper: torso - waistY,
    rh: 0.096 * H * b.hips,
    rw: 0.077 * H * b.waist,
    rc: 0.088 * H * b.chest,
    sh: 0.118 * H * b.shoulders,
    ua: 0.172 * H * b.arms,
    fa: 0.15 * H * b.arms,
    hand: 0.056 * H,
    headR: 0.064 * H,
    neckLen: 0.05 * H,
    neckR: 0.03 * H,
    thR0: 0.048 * H * Math.sqrt(b.hips),
    depthL: 0.68,
    depthU: 0.6,
  };
}

/** Rough body measurements (cm) for display */
export function measurements(b: Body) {
  const d = dims(b);
  return {
    shoulders: Math.round(d.sh * 2 * 0.86 * 100 + 6),
    hips: Math.round(d.rh * 2 * 100),
    inseam: Math.round((d.legLen - 0.03 * d.H) * 100),
  };
}

function lowerPts(d: Dims, i = 0): P[] {
  const { rh, rw, H, waistY } = d;
  return [
    [0, -0.056 * H - i],
    [rh * 0.55 + i, -0.05 * H - i * 0.6],
    [rh * 0.9 + i, -0.028 * H],
    [rh + i, 0],
    [rh * 0.98 + i, 0.035 * H],
    [(rh + rw) / 2 + i, waistY * 0.62],
    [rw + i, waistY + 0.01 * H],
  ];
}

function upperPts(d: Dims, i = 0, open = false): P[] {
  const { rw, rc, sh, H, upper, neckR } = d;
  const body: P[] = [
    [rw + i, 0],
    [rw * 1.03 + i, upper * 0.2],
    [rc * 0.96 + i, upper * 0.45],
    [rc + i, upper * 0.6],
    [(rc + sh) / 2 + i, upper * 0.76],
    [sh * 0.86 + i, upper * 0.88],
    [sh * 0.66 + i, upper * 0.97],
    [neckR * 1.55 + i, upper * 1.0],
  ];
  if (open) return [[rw * 0.98 + i, -0.025 * H], ...body];
  return [[0, -0.035 * H], [rw * 0.9, -0.025 * H], ...body, [0, upper * 1.01]];
}

function std(color: string, roughness = 0.6) {
  return new THREE.MeshStandardMaterial({ color: new THREE.Color(color), roughness, metalness: 0 });
}

/** Skin: soft sheen fakes the warm glow of light scattering under the surface */
function skinMaterial(color: string) {
  const base = new THREE.Color(color);
  const glow = base.clone().lerp(new THREE.Color("#ff6a4d"), 0.55);
  return new THREE.MeshPhysicalMaterial({
    color: base,
    roughness: 0.5,
    metalness: 0,
    sheen: 0.45,
    sheenRoughness: 0.45,
    sheenColor: glow,
    clearcoat: 0.05,
    clearcoatRoughness: 0.55,
    envMapIntensity: 0.8,
  });
}

function hairMaterial(color: string, matte: boolean) {
  const base = new THREE.Color(color);
  return new THREE.MeshPhysicalMaterial({
    color: base,
    roughness: matte ? 0.9 : 0.55,
    metalness: 0,
    sheen: matte ? 0.3 : 0.8,
    sheenRoughness: 0.35,
    sheenColor: base.clone().lerp(new THREE.Color("#ffffff"), 0.35),
  });
}

interface MeshOpts {
  pos?: [number, number, number];
  scale?: [number, number, number];
  rot?: [number, number, number];
}

function addMesh(parent: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material, o: MeshOpts = {}) {
  const m = new THREE.Mesh(geo, mat);
  if (o.pos) m.position.set(...o.pos);
  if (o.scale) m.scale.set(...o.scale);
  if (o.rot) m.rotation.set(...o.rot);
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

function group(parent: THREE.Object3D, name: string, pos: [number, number, number] = [0, 0, 0]) {
  const g = new THREE.Group();
  g.name = name;
  g.position.set(...pos);
  parent.add(g);
  return g;
}

export const JOINTS = [
  "hips", "spine", "neck", "head",
  "shL", "shR", "uaL", "uaR", "elL", "elR", "haL", "haR",
  "thL", "thR", "knL", "knR", "anL", "anR",
] as const;
export type JointName = (typeof JOINTS)[number];

export interface Avatar {
  root: THREE.Group;
  j: Record<JointName, THREE.Group>;
  d: Dims;
  pieces: THREE.Mesh[];
  shared: THREE.SphereGeometry;
}

export function buildAvatar(b: Body): Avatar {
  const d = dims(b);
  const H = d.H;
  const skin = skinMaterial(b.skin);
  const root = new THREE.Group();
  const j = {} as Record<JointName, THREE.Group>;
  const sph = new THREE.SphereGeometry(1, 36, 24);

  j.hips = group(root, "hips", [0, d.legLen, 0]);
  addMesh(j.hips, lathe(lowerPts(d)), skin, { scale: [1, 1, d.depthL] });
  j.spine = group(j.hips, "spine", [0, d.waistY, 0]);
  addMesh(j.spine, lathe(upperPts(d)), skin, { scale: [1, 1, d.depthU] });
  j.neck = group(j.spine, "neck", [0, d.upper * 0.97, 0]);
  addMesh(j.neck, lathe(taperPts(d.neckR * 1.1, d.neckR, d.neckLen + 0.02 * H, { cap0: 0.4, cap1: 0.4 })), skin, {
    rot: [Math.PI, 0, 0],
    pos: [0, -0.015 * H, 0],
  });
  j.head = group(j.neck, "head", [0, d.neckLen, 0]);
  const r = d.headR;
  addMesh(j.head, sph, skin, { pos: [0, r * 0.9, 0], scale: [r * 0.8, r * 1.04, r * 0.92] });
  addMesh(j.head, sph, skin, { pos: [0, r * 0.42, r * 0.1], scale: [r * 0.55, r * 0.5, r * 0.62] });
  addMesh(j.head, sph, skin, { pos: [0, r * 0.74, r * 0.82], scale: [r * 0.09, r * 0.16, r * 0.12] });
  for (const s of [-1, 1]) addMesh(j.head, sph, skin, { pos: [s * r * 0.78, r * 0.82, -r * 0.05], scale: [r * 0.1, r * 0.2, r * 0.14] });
  buildHair(j.head, d, b);

  for (const [side, s] of [["L", 1], ["R", -1]] as const) {
    const sh = (j[`sh${side}`] = group(j.spine, `sh${side}`, [s * d.sh * 0.86, d.upper * 0.86, 0]));
    addMesh(sh, sph, skin, { scale: [0.034 * H, 0.032 * H, 0.032 * H] });
    const ua = (j[`ua${side}`] = group(sh, `ua${side}`));
    addMesh(ua, lathe(taperPts(0.029 * H, 0.022 * H, d.ua), 24, 26), skin);
    const el = (j[`el${side}`] = group(ua, `el${side}`, [0, -d.ua, 0]));
    addMesh(el, lathe(taperPts(0.0225 * H, 0.016 * H, d.fa, { mid: [[0.024 * H, -d.fa * 0.35]] }), 24, 26), skin);
    const ha = (j[`ha${side}`] = group(el, `ha${side}`, [0, -d.fa, 0]));
    addMesh(ha, sph, skin, { pos: [0, -d.hand * 0.5, 0.002 * H], scale: [0.021 * H, d.hand * 0.55, 0.011 * H] });
    addMesh(ha, sph, skin, { pos: [0, -d.hand * 0.2, 0.012 * H], scale: [0.006 * H, d.hand * 0.32, 0.006 * H], rot: [0.3, 0, -s * 0.25] });

    const th = (j[`th${side}`] = group(j.hips, `th${side}`, [s * d.rh * 0.56, 0, 0]));
    addMesh(th, lathe(taperPts(d.thR0, 0.032 * H, d.thigh), 28, 30), skin);
    const kn = (j[`kn${side}`] = group(th, `kn${side}`, [0, -d.thigh, 0]));
    addMesh(kn, lathe(taperPts(0.032 * H, 0.019 * H, d.shin, { mid: [[0.036 * H, -d.shin * 0.3]] }), 24, 28), skin);
    const an = (j[`an${side}`] = group(kn, `an${side}`, [0, -d.shin, 0]));
    addMesh(an, sph, skin, { pos: [0, -d.ankleH * 0.5, 0.032 * H], scale: [0.026 * H, 0.022 * H, 0.075 * H] });
  }
  return { root, j, d, pieces: [], shared: sph };
}

function buildHair(head: THREE.Group, d: Dims, b: Body) {
  if (b.hair === "none") return;
  const r = d.headR;
  const H = d.H;
  const m = hairMaterial(b.hairColor, b.hair === "afro");
  const cap = new THREE.SphereGeometry(1, 36, 18, 0, Math.PI * 2, 0, Math.PI * 0.56);
  const capMesh = (scale: [number, number, number], pos: [number, number, number], rx = -0.35) =>
    addMesh(head, cap, m, { pos, scale, rot: [rx, 0, 0] });

  if (b.hair === "short") capMesh([r * 0.85, r * 1.08, r * 0.97], [0, r * 0.92, -r * 0.02]);
  if (b.hair === "afro") {
    const g = new THREE.IcosahedronGeometry(1, 3);
    const p = g.attributes.position;
    const v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      const n = 1 + 0.035 * Math.sin(v.x * 23) * Math.cos(v.y * 19 + v.z * 17);
      p.setXYZ(i, v.x * n, v.y * n, v.z * n);
    }
    g.computeVertexNormals();
    addMesh(head, g, m, { pos: [0, r * 1.18, -r * 0.18], scale: [r * 1.32, r * 1.18, r * 1.28] });
  }
  if (b.hair === "long" || b.hair === "bun" || b.hair === "braids") capMesh([r * 0.86, r * 1.08, r * 0.98], [0, r * 0.9, -r * 0.02], -0.2);
  if (b.hair === "long")
    addMesh(head, lathe(taperPts(r * 0.78, r * 0.55, 0.2 * H, { cap0: 0.6, cap1: 0.5 }), 28), m, {
      pos: [0, r * 1.0, -r * 0.32],
      scale: [1, 1, 0.55],
    });
  if (b.hair === "bun") addMesh(head, new THREE.SphereGeometry(r * 0.42, 24, 16), m, { pos: [0, r * 1.75, -r * 0.55] });
  if (b.hair === "braids") {
    const bg = lathe(taperPts(r * 0.07, r * 0.05, 0.19 * H), 10, 20);
    for (let k = 0; k < 13; k++) {
      const a = Math.PI * (0.22 + (0.56 * k) / 12) + Math.PI / 2;
      addMesh(head, bg, m, {
        pos: [Math.cos(a) * r * 0.78, r * 1.0, -Math.abs(Math.sin(a)) * r * 0.72 - r * 0.05],
        rot: [-0.08, 0, Math.cos(a) * 0.18],
      });
    }
  }
}

/* ---------- garments ---------- */
function fabricMaterial(lib: FabricLibrary, item: Item, geo: THREE.BufferGeometry, kind?: "print") {
  const info = geo.userData as Partial<LatheInfo>;
  const L = info.length || 0.4;
  const R = info.avgR || 0.08;
  const tile = TILE[item.pattern] || 0.3;
  let map: THREE.Texture;
  let ownsMap = false;
  if (kind === "print" && item.pattern === "print") map = lib.print(item);
  else {
    ownsMap = true;
    map = lib.tile(item).clone();
    map.needsUpdate = true;
    map.repeat.set(Math.max(1, Math.round((2 * Math.PI * R * 0.85) / tile)), Math.max(0.5, L / tile));
  }
  // Fabric: the pattern tile doubles as a bump map for weave texture; sheen gives
  // cotton and knits their soft edge highlight, satin gets a tighter specular instead.
  const satin = !!item.sheen;
  const tint = new THREE.Color(item.color).lerp(new THREE.Color("#ffffff"), 0.4);
  const mat = new THREE.MeshPhysicalMaterial({
    map,
    bumpMap: kind === "print" && item.pattern === "print" ? null : map,
    bumpScale: item.pattern === "denim" ? 1.2 : 0.6,
    roughness: satin ? 0.32 : item.pattern === "denim" ? 0.92 : 0.82,
    metalness: 0,
    sheen: satin ? 0 : item.pattern === "denim" ? 0.25 : 0.6,
    sheenRoughness: 0.8,
    sheenColor: tint,
    specularIntensity: satin ? 1 : 0.4,
    side: THREE.DoubleSide,
  });
  mat.userData.ownsMap = ownsMap;
  return mat;
}

const SLOT_ORDER: Slot[] = ["full", "bottom", "top", "outer", "shoes"];

export function dressAvatar(av: Avatar, lib: FabricLibrary, outfit: Partial<Record<Slot, Item | null>>) {
  for (const p of av.pieces) {
    p.parent?.remove(p);
    if (p.geometry !== av.shared) p.geometry.dispose();
    const mat = p.material as THREE.MeshStandardMaterial;
    // tile clones belong to the material; print textures belong to the library
    if (mat.map && mat.userData.ownsMap) mat.map.dispose();
    mat.dispose();
  }
  av.pieces = [];
  for (const slot of SLOT_ORDER) {
    const it = outfit[slot];
    if (it) addGarment(av, lib, it);
  }
}

function addGarment(av: Avatar, lib: FabricLibrary, item: Item) {
  const { j, d } = av;
  const H = d.H;
  const piece = (parent: THREE.Object3D, geo: THREE.BufferGeometry, o: MeshOpts & { kind?: "print" } = {}) => {
    const m = addMesh(parent, geo, fabricMaterial(lib, item, geo, o.kind), o);
    av.pieces.push(m);
    return m;
  };
  const ball = (parent: THREE.Object3D, r: number, o: MeshOpts = {}) => piece(parent, new THREE.SphereGeometry(r, 20, 14), o);
  const torsoTop = (i: number, hemY: number, print: boolean) => {
    piece(j.hips, lathe(cutBelow(lowerPts(d, i).slice(1), hemY)), { scale: [1, 1, d.depthL] });
    piece(j.spine, lathe(upperPts(d, i, true)), { scale: [1, 1, d.depthU], kind: print ? "print" : undefined });
  };
  const sleeves = (i: number, uaFrac: number, faFrac: number) => {
    for (const s of ["L", "R"] as const) {
      ball(j[`sh${s}`], 0.031 * H + i * 0.8);
      piece(j[`ua${s}`], lathe(taperPts(0.029 * H + i, 0.022 * H + i * (uaFrac < 1 ? 1.4 : 1), d.ua * uaFrac, { open1: true }), 24, 22));
      if (faFrac > 0) {
        ball(j[`el${s}`], 0.0225 * H + i);
        piece(j[`el${s}`], lathe(taperPts(0.0225 * H + i, 0.017 * H + i, d.fa * faFrac, { open0: true, open1: true }), 24, 18));
      }
    }
  };
  const legs = (i: number, thFrac: number, shFrac: number, flare = 0) => {
    for (const s of ["L", "R"] as const) {
      piece(j[`th${s}`], lathe(taperPts(d.thR0 + i, 0.032 * H + i + (thFrac < 1 ? 0.01 * H : 0), d.thigh * thFrac, { open1: true, cap0: 0.6 }), 26, 22));
      if (shFrac > 0) {
        ball(j[`kn${s}`], 0.032 * H + i);
        piece(
          j[`kn${s}`],
          lathe(taperPts(0.032 * H + i, 0.019 * H + i + flare, d.shin * shFrac, { open0: true, open1: true, mid: [[0.035 * H + i, -d.shin * 0.3]] }), 24, 20),
        );
      }
    }
  };
  const collar = (rScale: number, tube: number) =>
    piece(j.spine, new THREE.TorusGeometry(d.neckR * rScale, tube, 10, 28), {
      pos: [0, d.upper * 0.97, 0],
      rot: [Math.PI / 2 - 0.2, 0, 0],
      scale: [1.2, 0.9, 1],
    });
  const o1 = 0.0065 * H;

  switch (item.cat) {
    case "tee":
      torsoTop(o1, -0.02 * H, true);
      sleeves(o1 * 1.2, 0.42, 0);
      break;
    case "long":
      torsoTop(o1, -0.02 * H, true);
      sleeves(o1, 1, 0.97);
      break;
    case "hoodie": {
      const i = 0.016 * H;
      torsoTop(i, -0.05 * H, true);
      sleeves(i * 0.8, 1, 0.92);
      piece(j.spine, new THREE.TorusGeometry(d.neckR * 2.1, 0.022 * H, 12, 28), {
        pos: [0, d.upper * 0.98, -0.02 * H],
        rot: [Math.PI / 2 - 0.35, 0, 0],
        scale: [1.15, 1, 1],
      });
      piece(j.spine, lathe(taperPts(0.002, d.headR * 0.85, 0.11 * H, { cap0: 0.2, cap1: 0.9 })), {
        pos: [0, d.upper * 0.98 + 0.11 * H, -d.headR * 0.95],
        scale: [1, 1, 0.45],
      });
      break;
    }
    case "jacket": {
      const i = 0.014 * H;
      torsoTop(i, -0.04 * H, false);
      sleeves(i * 0.85, 1, 0.95);
      collar(1.95, 0.012 * H);
      break;
    }
    case "coat": {
      const i = 0.017 * H;
      torsoTop(i, -0.01 * H, false);
      sleeves(i * 0.85, 1, 0.97);
      piece(j.hips, lathe([[d.rh * 1.75, -d.thigh * 1.05], [d.rh * 1.25 + i, -0.05 * H], [d.rh + i, 0]], 36, 16), { scale: [1, 1, 0.8] });
      collar(2.0, 0.016 * H);
      break;
    }
    case "pants":
      piece(j.hips, lathe(lowerPts(d, o1 * 1.1)), { scale: [1, 1, d.depthL] });
      legs(o1 * 1.2, 1, 0.94, /jean|wide|cargo/i.test(item.name) ? 0.012 * H : 0.006 * H);
      break;
    case "shorts":
      piece(j.hips, lathe(lowerPts(d, o1 * 1.3)), { scale: [1, 1, d.depthL] });
      legs(o1 * 2.2, 0.4, 0);
      break;
    case "skirt":
      piece(j.hips, lathe(cutBelow(lowerPts(d, o1).slice(1), -0.02 * H)), { scale: [1, 1, d.depthL] });
      piece(
        j.hips,
        lathe([[d.rh * 1.75, -(d.thigh + d.shin * 0.3)], [d.rh * 1.15 + o1, -0.04 * H], [d.rh + o1, 0], [d.rw + o1 * 1.5, d.waistY + 0.01 * H]], 40, 22),
        { scale: [1, 1, 0.82] },
      );
      break;
    case "dress":
      piece(j.spine, lathe(upperPts(d, o1, true)), { scale: [1, 1, d.depthU], kind: "print" });
      piece(
        j.hips,
        lathe([[d.rh * 1.65, -(d.thigh + d.shin * 0.05)], [d.rh * 1.12 + o1, -0.04 * H], [d.rh + o1, 0], [d.rw + o1 * 1.2, d.waistY + 0.012 * H]], 40, 22),
        { scale: [1, 1, 0.8] },
      );
      for (const s of ["L", "R"] as const) ball(j[`sh${s}`], 0.031 * H + o1 * 0.3, { scale: [1, 0.55, 1], pos: [0, 0.012 * H, 0] });
      break;
    case "sneaker":
    case "boot":
      for (const s of ["L", "R"] as const) {
        const an = j[`an${s}`];
        piece(an, av.shared, { pos: [0, -d.ankleH * 0.45, 0.033 * H], scale: [0.03 * H, 0.026 * H, 0.081 * H] });
        const sole = new THREE.Mesh(new THREE.BoxGeometry(0.062 * H, 0.012 * H, 0.165 * H), std(item.cat === "sneaker" ? "#fafafa" : "#0b0b0b", 0.7));
        sole.position.set(0, -d.ankleH + 0.006 * H, 0.033 * H);
        sole.castShadow = true;
        an.add(sole);
        av.pieces.push(sole);
        if (item.cat === "boot")
          piece(j[`kn${s}`], lathe(taperPts(0.026 * H, 0.023 * H, d.shin * 0.42, { open0: true, cap1: 0.3 }), 24, 14), { pos: [0, -d.shin * 0.6, 0] });
      }
      break;
  }
}

export function disposeAvatar(av: Avatar) {
  av.root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh) {
      m.geometry.dispose();
      const mat = m.material as THREE.MeshStandardMaterial;
      mat.dispose();
    }
  });
}
