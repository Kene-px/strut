import * as THREE from "three";
import { FBXLoader } from "three/examples/jsm/loaders/FBXLoader.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { JointName } from "./avatar";

/**
 * Motion capture playback.
 *
 * Clips are standard Mixamo animations (FBX or GLB) listed in
 * /public/animations/manifest.json. They play on an invisible copy of the
 * Mixamo skeleton, and every frame the bone rotations are retargeted onto
 * Strut's avatar rig by comparing each bone with its T-pose:
 *
 *   targetWorld = sourceWorld(t) · sourceRest⁻¹ · targetRest
 *
 * so differences in bone axes between the two skeletons cancel out.
 */

export type ClipKind = "walk" | "idle" | "pose";

export interface ClipEntry {
  id: string;
  file: string;
  label: string;
  kind: ClipKind;
  desc?: string;
  /** animation name inside the file, when it holds several */
  clip?: string;
}

export interface ClipInfo {
  id: string;
  label: string;
  kind: ClipKind;
  desc?: string;
}

interface Manifest {
  clips: ClipEntry[];
}

interface LoadedClip {
  entry: ClipEntry;
  action: THREE.AnimationAction;
  duration: number;
  /** forward travel per second in source units (0 for in-place clips) */
  speed: number;
  /** sideways drift per second in source units */
  drift: number;
}

/** Strut joint ← Mixamo bone (without the "mixamorig" prefix), in hierarchy order */
const MAP: [JointName, string][] = [
  ["hips", "Hips"],
  ["spine", "Spine2"],
  ["neck", "Neck"],
  ["head", "Head"],
  ["shL", "LeftShoulder"],
  ["uaL", "LeftArm"],
  ["elL", "LeftForeArm"],
  ["haL", "LeftHand"],
  ["shR", "RightShoulder"],
  ["uaR", "RightArm"],
  ["elR", "RightForeArm"],
  ["haR", "RightHand"],
  ["thL", "LeftUpLeg"],
  ["knL", "LeftLeg"],
  ["anL", "LeftFoot"],
  ["thR", "RightUpLeg"],
  ["knR", "RightLeg"],
  ["anR", "RightFoot"],
];

const PARENT: Record<JointName, JointName | null> = {
  hips: null, spine: "hips", neck: "spine", head: "neck",
  shL: "spine", uaL: "shL", elL: "uaL", haL: "elL",
  shR: "spine", uaR: "shR", elR: "uaR", haR: "elR",
  thL: "hips", knL: "thL", anL: "knL",
  thR: "hips", knR: "thR", anR: "knR",
};

/** Strut's rig in a T-pose: everything neutral except the arms raised sideways */
function targetRest(): Record<JointName, THREE.Quaternion> {
  const out = {} as Record<JointName, THREE.Quaternion>;
  const zL = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 2);
  const zR = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -Math.PI / 2);
  for (const [n] of MAP) out[n] = new THREE.Quaternion();
  for (const n of ["uaL", "elL", "haL"] as JointName[]) out[n] = zL.clone();
  for (const n of ["uaR", "elR", "haR"] as JointName[]) out[n] = zR.clone();
  return out;
}

const boneKey = (name: string) => name.replace(/^mixamorig\d*[:_]?/i, "");

export interface MocapSample {
  q: Record<JointName, THREE.Quaternion>;
  /** hip offset from rest, in avatar metres */
  x: number;
  y: number;
}

export class Mocap {
  clips = new Map<string, LoadedClip>();
  private rig: THREE.Object3D | null = null;
  private bones = new Map<string, THREE.Bone>();
  private restWorldInv = new Map<string, THREE.Quaternion>();
  private restHips = new THREE.Vector3();
  private mixer: THREE.AnimationMixer | null = null;
  private current: LoadedClip | null = null;
  private tRest = targetRest();
  private tmpQ = new THREE.Quaternion();
  private tmpV = new THREE.Vector3();
  private rootInv = new THREE.Quaternion();
  private out: MocapSample;

  constructor() {
    const q = {} as Record<JointName, THREE.Quaternion>;
    for (const [n] of MAP) q[n] = new THREE.Quaternion();
    this.out = { q, x: 0, y: 0 };
  }

  get ready() {
    return this.clips.size > 0;
  }

  /** Hip height of the Mixamo skeleton in its own units */
  get sourceHipHeight() {
    return this.restHips.y || 1;
  }

  list(): ClipInfo[] {
    return [...this.clips.values()].map(({ entry }) => ({ id: entry.id, label: entry.label, kind: entry.kind, desc: entry.desc }));
  }

  first(kind: ClipKind): string | null {
    for (const c of this.clips.values()) if (c.entry.kind === kind) return c.entry.id;
    return null;
  }

  ofKind(kind: ClipKind): string[] {
    return [...this.clips.values()].filter((c) => c.entry.kind === kind).map((c) => c.entry.id);
  }

  speed(id: string) {
    return this.clips.get(id)?.speed ?? 0;
  }

  /** Loads every clip in the manifest. Missing or broken files are skipped. */
  async load(manifestUrl = "/animations/manifest.json"): Promise<void> {
    let manifest: Manifest;
    try {
      const res = await fetch(manifestUrl, { cache: "no-cache" });
      if (!res.ok) return;
      manifest = (await res.json()) as Manifest;
    } catch {
      return;
    }
    const base = manifestUrl.replace(/[^/]*$/, "");
    for (const entry of manifest.clips ?? []) {
      try {
        const { root, clip } = await loadFile(base + entry.file, entry.clip);
        if (!clip) continue;
        if (!this.rig) this.adoptRig(root);
        this.addClip(entry, clip);
      } catch (e) {
        console.warn(`[strut] couldn't load animation ${entry.file}`, e);
      }
    }
  }

  private adoptRig(root: THREE.Object3D) {
    this.rig = root;
    root.updateMatrixWorld(true);
    root.traverse((o) => {
      const b = o as THREE.Bone;
      if (b.isBone && !this.bones.has(boneKey(b.name))) this.bones.set(boneKey(b.name), b);
    });
    // Rest (bind) pose: from the skin's bind matrices when there is a mesh,
    // otherwise from the file's default transforms (Mixamo's T-pose).
    let skinned: THREE.SkinnedMesh | null = null;
    root.traverse((o) => {
      if (!skinned && (o as THREE.SkinnedMesh).isSkinnedMesh) skinned = o as THREE.SkinnedMesh;
    });
    const rootQ = root.getWorldQuaternion(new THREE.Quaternion());
    const rootQInv = rootQ.clone().invert();
    const rootPos = root.getWorldPosition(new THREE.Vector3());
    const bindWorld = new Map<THREE.Bone, THREE.Matrix4>();
    const sk = (skinned as THREE.SkinnedMesh | null)?.skeleton;
    // boneInverses are relative to the mesh's bind matrix, so bring them back into world space
    const bindMatrix = (skinned as THREE.SkinnedMesh | null)?.bindMatrix;
    if (sk && bindMatrix) sk.bones.forEach((b, i) => bindWorld.set(b, bindMatrix.clone().multiply(sk.boneInverses[i].clone().invert())));
    for (const [key, bone] of this.bones) {
      const m = bindWorld.get(bone) ?? bone.matrixWorld;
      const q = new THREE.Quaternion();
      const p = new THREE.Vector3();
      m.decompose(p, q, new THREE.Vector3());
      q.premultiply(rootQInv);
      this.restWorldInv.set(key, q.invert());
      if (key === "Hips") this.restHips.copy(p.sub(rootPos).applyQuaternion(rootQInv).divideScalar(root.getWorldScale(new THREE.Vector3()).x || 1));
    }
    this.mixer = new THREE.AnimationMixer(root);
  }

  private addClip(entry: ClipEntry, raw: THREE.AnimationClip) {
    if (!this.mixer || !this.rig) return;
    // Point every track at this rig's bone names and drop scale tracks.
    const tracks: THREE.KeyframeTrack[] = [];
    for (const t of raw.tracks) {
      const dot = t.name.lastIndexOf(".");
      const node = t.name.slice(0, dot);
      const prop = t.name.slice(dot + 1);
      if (prop === "scale") continue;
      const bone = this.bones.get(boneKey(node.split("/").pop() || node));
      if (!bone) continue;
      if (prop === "position" && boneKey(bone.name) !== "Hips") continue;
      const c = t.clone();
      c.name = `${bone.name}.${prop}`;
      tracks.push(c);
    }
    const clip = new THREE.AnimationClip(entry.id, raw.duration, tracks);
    const action = this.mixer.clipAction(clip);
    action.setLoop(THREE.LoopRepeat, Infinity);

    // Measure root travel per loop so walks can move the avatar at the clip's real pace.
    let speed = 0;
    let drift = 0;
    if (clip.duration > 0 && this.bones.has("Hips")) {
      action.play();
      action.time = 0;
      this.mixer.update(0);
      const p0 = this.hipsInRig();
      action.time = clip.duration - 1e-4;
      this.mixer.update(0);
      const p1 = this.hipsInRig();
      action.stop();
      const dz = p1.z - p0.z;
      if (Math.abs(dz) > this.sourceHipHeight * 0.3) {
        speed = dz / clip.duration;
        drift = (p1.x - p0.x) / clip.duration;
      }
    }
    this.clips.set(entry.id, { entry, action, duration: clip.duration, speed, drift });
  }

  /** Hips position in the rig's own space and units */
  private hipsInRig(): THREE.Vector3 {
    const rig = this.rig!;
    rig.updateMatrixWorld(true);
    const inv = rig.getWorldQuaternion(new THREE.Quaternion()).invert();
    const rootPos = rig.getWorldPosition(new THREE.Vector3());
    const p = this.bones.get("Hips")!.getWorldPosition(this.tmpV).sub(rootPos).applyQuaternion(inv);
    return p.divideScalar(rig.getWorldScale(new THREE.Vector3()).x || 1).clone();
  }

  /** Cross-fade to a clip. Returns false when the clip isn't loaded. */
  play(id: string, fade = 0.35): boolean {
    const c = this.clips.get(id);
    if (!c) return false;
    if (this.current === c) return true;
    c.action.reset().setEffectiveWeight(1).play();
    // From another clip, cross-fade. From nothing, start at full weight: fading in
    // would blend from the skeleton's T-pose. Strut smooths the change itself.
    if (this.current) this.current.action.crossFadeTo(c.action, fade, false);
    this.current = c;
    return true;
  }

  stop() {
    this.mixer?.stopAllAction();
    this.current = null;
  }

  get playing(): string | null {
    return this.current?.entry.id ?? null;
  }

  update(dt: number, timeScale = 1) {
    if (!this.mixer) return;
    this.mixer.timeScale = timeScale;
    this.mixer.update(dt);
  }

  /**
   * Retargets the current skeleton pose onto Strut joint rotations (local quaternions).
   * hipScale converts source units to avatar metres (avatar hip height / source hip height).
   */
  sample(hipScale: number): MocapSample {
    const rig = this.rig!;
    rig.updateMatrixWorld(true);
    rig.getWorldQuaternion(this.rootInv).invert();
    const world = {} as Record<JointName, THREE.Quaternion>;
    for (const [n, key] of MAP) {
      const bone = this.bones.get(key);
      const restInv = this.restWorldInv.get(key);
      const parent = PARENT[n];
      const parentWorld = parent ? world[parent] : null;
      let w: THREE.Quaternion;
      if (bone && restInv) {
        w = bone.getWorldQuaternion(new THREE.Quaternion()).premultiply(this.rootInv).multiply(restInv).multiply(this.tRest[n]);
      } else {
        // bone missing: follow the parent, keeping the rest offset
        const pRest = parent ? this.tRest[parent] : new THREE.Quaternion();
        w = (parentWorld ? parentWorld.clone() : new THREE.Quaternion()).multiply(pRest.clone().invert()).multiply(this.tRest[n]);
      }
      world[n] = w;
      const local = parentWorld ? parentWorld.clone().invert().multiply(w) : w.clone();
      this.out.q[n].copy(local);
    }
    // Hip offset (height bob and sway), with the clip's forward travel removed
    if (this.bones.has("Hips")) {
      const p = this.hipsInRig();
      const c = this.current;
      const t = c ? c.action.time : 0;
      const x = p.x - this.restHips.x - (c ? c.drift * t : 0);
      const y = p.y - this.restHips.y;
      this.out.x = clampAbs(x * hipScale, 0.12);
      this.out.y = clampAbs(y * hipScale, 0.25);
    }
    return this.out;
  }
}

const clampAbs = (v: number, m: number) => Math.max(-m, Math.min(m, v));

async function loadFile(url: string, name?: string): Promise<{ root: THREE.Object3D; clip: THREE.AnimationClip | null }> {
  const pick = (list: THREE.AnimationClip[]) => (name ? list.find((a) => a.name === name) : list[0]) ?? null;
  if (/\.(glb|gltf)$/i.test(url)) {
    const g = await new GLTFLoader().loadAsync(url);
    return { root: g.scene, clip: pick(g.animations) };
  }
  const fbx = await new FBXLoader().loadAsync(url);
  return { root: fbx, clip: pick(fbx.animations) };
}
