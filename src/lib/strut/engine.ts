import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { clamp, lerp } from "@/lib/utils";
import { buildAvatar, disposeAvatar, dressAvatar, JOINTS, type Avatar, type JointName } from "./avatar";
import { FabricLibrary } from "./fabric";
import { Mocap, type ClipInfo } from "./mocap";
import { END_POSES, POSES, poseFrame, walkFrame, type PoseFrame } from "./motion";
import { PostFX, type Quality } from "./post";
import type { Body, Item, Mode, PoseId, PoseName, Slot, StageName, ViewName } from "./types";

export interface EngineStatus {
  mode: Mode;
  label: string;
}

const STAGES: Record<StageName, {
  bg: string; floor: string; runway: string; hemi: number; key: number; keyCol: string; env: number;
  rimL: string; rimR: string; fog: [number, number]; edges: boolean; back: string; slit: string; exposure: number;
}> = {
  runway: { bg: "#09090b", floor: "#0b0b0d", runway: "#0d0d10", hemi: 0.7, key: 6.0, keyCol: "#fff4e8", env: 0.35, rimL: "#9fb4ff", rimR: "#ffd9c2", fog: [9, 22], edges: true, back: "#111114", slit: "#27272a", exposure: 1.0 },
  studio: { bg: "#3f3f46", floor: "#52525b", runway: "#5c5c66", hemi: 1.6, key: 3.4, keyCol: "#ffffff", env: 0.9, rimL: "#e4e4e7", rimR: "#e4e4e7", fog: [10, 30], edges: false, back: "#52525b", slit: "#5c5c66", exposure: 0.95 },
  golden: { bg: "#1c130d", floor: "#2a1c12", runway: "#3a2718", hemi: 0.9, key: 7.0, keyCol: "#ffb36b", env: 0.4, rimL: "#6f7dff", rimR: "#ff8a4c", fog: [8, 24], edges: true, back: "#2a1c12", slit: "#4a2e18", exposure: 1.05 },
};

const VIEWS: Record<ViewName, { pos: [number, number, number]; tgt: [number, number, number] }> = {
  front: { pos: [0, 1.35, 5.6], tgt: [0, 1.0, 0] },
  three: { pos: [3.4, 1.5, 4.3], tgt: [0, 1.0, 0] },
  side: { pos: [5.4, 1.25, 0], tgt: [0, 1.0, 0] },
  back: { pos: [0, 1.5, -5.4], tgt: [0, 1.0, 0] },
  low: { pos: [0.9, 0.35, 3.9], tgt: [0, 1.15, 0] },
};

const FRONT_Z = 1.3;
const BACK_Z = -5.2;
const SPEED = 1.15;

type WalkState = "walk" | "pose" | "turn";

interface Target {
  q: Record<JointName, THREE.Quaternion>;
  ry: number;
  y: number;
  x: number;
}

const isMocap = (p: PoseId): p is `mocap:${string}` => p.startsWith("mocap:");
const clipOf = (p: PoseId) => p.slice(6);

export class StrutEngine {
  onStatus?: (s: EngineStatus) => void;
  onClips?: (clips: ClipInfo[]) => void;

  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(32, 1, 0.05, 60);
  private controls: OrbitControls;
  private post: PostFX;
  private fabrics = new FabricLibrary();
  private mocap = new Mocap();
  private avatar: Avatar | null = null;
  private body: Body | null = null;
  private outfit: Partial<Record<Slot, Item | null>> = {};
  private raf = 0;
  private timer = new THREE.Timer();
  private ro: ResizeObserver;
  private disposed = false;

  private hemi: THREE.HemisphereLight;
  private key: THREE.DirectionalLight;
  private rimL: THREE.DirectionalLight;
  private rimR: THREE.DirectionalLight;
  private floorMat: THREE.MeshStandardMaterial;
  private runwayMat: THREE.MeshPhysicalMaterial;
  private backMat: THREE.MeshStandardMaterial;
  private slitMat: THREE.MeshBasicMaterial;
  private edges = new THREE.Group();

  private mode: Mode = "pose";
  private pose: PoseId = "contrapposto";
  private t = 0;
  private pace = 1;
  private sway = 1;
  private follow = true;
  private spinAngle = 0;
  private walk = { z: 0, heading: 0, phase: 0, state: "walk" as WalkState, dir: 1, timer: 0, endIdx: 0, endPose: "handhip" as PoseId, from: 0, to: 0 };
  private cur: Target;
  private tgt: Target;
  private euler = new THREE.Euler();
  private camAnim: { t: number; fromP: THREE.Vector3; fromT: THREE.Vector3; toP: THREE.Vector3; toT: THREE.Vector3 } | null = null;

  constructor(private canvas: HTMLCanvasElement, private container: HTMLElement, quality?: Quality) {
    const r = (this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, preserveDrawingBuffer: true, powerPreference: "high-performance" }));
    r.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;

    const mk = (): Target => {
      const q = {} as Record<JointName, THREE.Quaternion>;
      for (const n of JOINTS) q[n] = new THREE.Quaternion();
      return { q, ry: 0, y: 0, x: 0 };
    };
    this.cur = mk();
    this.tgt = mk();

    this.scene.background = new THREE.Color("#09090b");
    this.scene.fog = new THREE.Fog("#09090b", 9, 22);
    const pmrem = new THREE.PMREMGenerator(r);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();
    this.camera.position.set(...VIEWS.front.pos);

    const c = (this.controls = new OrbitControls(this.camera, canvas));
    c.target.set(0, 1, 0);
    c.enableDamping = true;
    c.dampingFactor = 0.08;
    c.minDistance = 1.4;
    c.maxDistance = 11;
    c.maxPolarAngle = Math.PI * 0.53;
    c.enablePan = false;

    this.hemi = new THREE.HemisphereLight("#c7cbe0", "#1a1a1f", 0.7);
    this.key = new THREE.DirectionalLight("#fff4e8", 6.0);
    this.key.castShadow = true;
    this.key.shadow.mapSize.set(2048, 2048);
    this.key.shadow.bias = -0.0004;
    this.key.shadow.normalBias = 0.02;
    this.key.shadow.radius = 4;
    const sc = this.key.shadow.camera;
    sc.left = -1.6; sc.right = 1.6; sc.top = 2.4; sc.bottom = -0.4; sc.near = 1; sc.far = 14;
    this.rimL = new THREE.DirectionalLight("#9fb4ff", 2.8);
    this.rimL.position.set(-3, 3, -4);
    this.rimR = new THREE.DirectionalLight("#ffd9c2", 1.9);
    this.rimR.position.set(3, 2.5, -3);
    const fill = new THREE.DirectionalLight("#ffffff", 0.8);
    fill.position.set(-2, 2, 4);
    this.scene.add(this.hemi, this.key, this.key.target, this.rimL, this.rimR, fill);

    this.floorMat = new THREE.MeshStandardMaterial({ color: "#0b0b0d", roughness: 0.95, envMapIntensity: 0.2 });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), this.floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.runwayMat = new THREE.MeshPhysicalMaterial({ color: "#0d0d10", roughness: 0.4, metalness: 0, clearcoat: 0.7, clearcoatRoughness: 0.12, envMapIntensity: 0.1 });
    const runway = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.04, 16), this.runwayMat);
    runway.position.set(0, 0.02, -3.2);
    runway.receiveShadow = true;
    const edgeMat = new THREE.MeshBasicMaterial({ color: "#e4e4e7" });
    const dotGeo = new THREE.SphereGeometry(0.014, 8, 6);
    for (const sx of [-1.1, 1.1]) {
      const e = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.045, 16), edgeMat);
      e.position.set(sx, 0.022, -3.2);
      this.edges.add(e);
      for (let z = 4.6; z > -11; z -= 0.8) {
        const d = new THREE.Mesh(dotGeo, edgeMat);
        d.position.set(sx * 1.06, 0.03, z);
        this.edges.add(d);
      }
    }
    this.backMat = new THREE.MeshStandardMaterial({ color: "#111114", roughness: 0.9, envMapIntensity: 0.2 });
    const back = new THREE.Mesh(new THREE.PlaneGeometry(9, 5), this.backMat);
    back.position.set(0, 2.5, -11.2);
    this.slitMat = new THREE.MeshBasicMaterial({ color: "#27272a" });
    const slit = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 3.2), this.slitMat);
    slit.position.set(0, 1.6, -11.18);
    this.scene.add(floor, runway, this.edges, back, slit);

    this.post = new PostFX(r, this.scene, this.camera);
    this.post.setQuality(quality ?? defaultQuality());

    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(container);
    this.resize();
    this.setStage("runway");
    this.raf = requestAnimationFrame(this.frame);

    this.mocap.load().then(() => {
      if (this.disposed) return;
      this.onClips?.(this.mocap.list());
      this.emit();
    });
  }

  /* ---------- public API ---------- */
  get motionCapture() {
    return this.mocap.ready;
  }

  setBody(b: Body) {
    this.body = b;
    this.rebuild();
  }

  setOutfit(outfit: Partial<Record<Slot, Item | null>>) {
    this.outfit = outfit;
    if (this.avatar) dressAvatar(this.avatar, this.fabrics, outfit);
  }

  setPose(p: PoseId) {
    this.pose = p;
    this.setMode("pose");
  }

  setMode(mode: Mode) {
    const w = this.walk;
    if (mode === "strut" && this.mode !== "strut") {
      const z = this.avatar ? this.avatar.root.position.z : 0;
      this.cur.ry = wrap(this.cur.ry);
      Object.assign(w, { z, phase: 0, timer: 0, heading: this.cur.ry, from: this.cur.ry });
      if (z > -0.5) Object.assign(w, { state: "turn", to: Math.PI, dir: -1 });
      else Object.assign(w, { state: "walk", dir: 1, heading: 0 });
    }
    if (mode !== "strut" && this.mode === "strut") {
      this.cur.ry = wrap(this.cur.ry);
      this.spinAngle = 0;
    }
    this.mode = mode;
    this.emit();
  }

  setPace(v: number) { this.pace = clamp(v, 0.4, 2); }
  setSway(v: number) { this.sway = clamp(v, 0, 2); }
  setFollow(v: boolean) { this.follow = v; }
  setQuality(q: Quality) { this.post.setQuality(q); }
  get quality(): Quality { return this.post.quality; }

  setView(name: ViewName) {
    const v = VIEWS[name];
    const z = this.avatar ? this.avatar.root.position.z : 0;
    this.camAnim = {
      t: 0,
      fromP: this.camera.position.clone(),
      fromT: this.controls.target.clone(),
      toP: new THREE.Vector3(v.pos[0], v.pos[1], v.pos[2] + z),
      toT: new THREE.Vector3(v.tgt[0], v.tgt[1], v.tgt[2] + z),
    };
  }

  setStage(name: StageName) {
    const s = STAGES[name];
    (this.scene.background as THREE.Color).set(s.bg);
    const fog = this.scene.fog as THREE.Fog;
    fog.color.set(s.bg);
    fog.near = s.fog[0];
    fog.far = s.fog[1];
    this.scene.environmentIntensity = s.env;
    this.floorMat.color.set(s.floor);
    this.runwayMat.color.set(s.runway);
    this.hemi.intensity = s.hemi;
    this.key.intensity = s.key;
    this.key.color.set(s.keyCol);
    this.rimL.color.set(s.rimL);
    this.rimR.color.set(s.rimR);
    this.edges.visible = s.edges;
    this.backMat.color.set(s.back);
    this.slitMat.color.set(s.slit);
    this.renderer.toneMappingExposure = s.exposure;
  }

  /** PNG data URL of the current frame */
  snapshot(): string {
    this.post.render(0);
    return this.canvas.toDataURL("image/png");
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.ro.disconnect();
    this.controls.dispose();
    this.post.dispose();
    if (this.avatar) disposeAvatar(this.avatar);
    this.fabrics.dispose();
    this.scene.environment?.dispose();
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) {
        m.geometry.dispose();
        (m.material as THREE.Material).dispose();
      }
    });
    this.renderer.dispose();
  }

  /* ---------- internals ---------- */
  private poseLabel(p: PoseId): string {
    if (isMocap(p)) return this.mocap.list().find((c) => c.id === clipOf(p))?.label ?? "Motion capture";
    return POSES[p as PoseName].label;
  }

  private emit() {
    if (!this.onStatus) return;
    let label: string;
    if (this.mode === "strut") label = this.walk.state === "pose" ? `Strut · ${this.poseLabel(this.walk.endPose)}` : "Strutting";
    else label = `Pose: ${this.poseLabel(this.pose)}`;
    this.onStatus({ mode: this.mode, label });
  }

  private rebuild() {
    if (!this.body) return;
    const z = this.avatar ? this.avatar.root.position.z : 0;
    if (this.avatar) {
      this.scene.remove(this.avatar.root);
      disposeAvatar(this.avatar);
    }
    this.avatar = buildAvatar(this.body);
    dressAvatar(this.avatar, this.fabrics, this.outfit);
    this.avatar.root.position.z = z;
    this.scene.add(this.avatar.root);
    this.applyRig();
  }

  private resize() {
    const r = this.container.getBoundingClientRect();
    const w = Math.max(1, r.width);
    const h = Math.max(1, r.height);
    this.renderer.setSize(w, h, false);
    this.post.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.fov = w / h < 0.8 ? 40 : 32;
    this.camera.updateProjectionMatrix();
  }

  private hipScale() {
    return this.avatar ? this.avatar.d.legLen / this.mocap.sourceHipHeight : 0.01;
  }

  /** Writes a procedural pose into the target */
  private fromFrame(f: PoseFrame) {
    for (const n of JOINTS) {
      const r = f.j[n];
      this.tgt.q[n].setFromEuler(this.euler.set(r[0], r[1], r[2]));
    }
    this.tgt.ry = f.ry;
    this.tgt.y = f.y;
    this.tgt.x = f.x;
  }

  /** Plays a clip and writes its retargeted pose into the target. False if unavailable. */
  private fromClip(id: string | null, dt: number, timeScale = 1): boolean {
    if (!id || !this.mocap.play(id)) return false;
    this.mocap.update(dt, timeScale);
    const s = this.mocap.sample(this.hipScale());
    for (const n of JOINTS) this.tgt.q[n].copy(s.q[n]);
    this.tgt.ry = 0;
    this.tgt.y = s.y;
    this.tgt.x = s.x;
    return true;
  }

  private stepStrut(dt: number): number {
    const w = this.walk;
    const walkClip = this.mocap.first("walk");
    const clipSpeed = walkClip ? this.mocap.speed(walkClip) * this.hipScale() : 0;
    const v = (clipSpeed > 0.3 ? clipSpeed : SPEED) * this.pace;
    const freq = v / 1.45;
    let k = 14;
    if (w.state === "walk") {
      w.phase += dt * freq * Math.PI * 2;
      w.z += w.dir * v * dt;
      if (this.fromClip(walkClip, dt, this.pace)) {
        // sway slider scales the clip's own hip movement
        this.tgt.x *= this.sway;
        k = 22;
      } else this.fromFrame(walkFrame(w.phase, 1, this.sway));
      if (w.dir > 0 && w.z >= FRONT_Z) {
        w.z = FRONT_Z;
        w.state = "pose";
        w.timer = 0;
        const clips = this.mocap.ofKind("pose").map((id) => `mocap:${id}` as PoseId);
        const list: PoseId[] = clips.length ? clips : END_POSES;
        w.endPose = list[w.endIdx++ % list.length];
        this.emit();
      }
      if (w.dir < 0 && w.z <= BACK_Z) {
        w.z = BACK_Z;
        Object.assign(w, { state: "turn", timer: 0, from: w.heading, to: w.heading + Math.PI });
      }
    } else if (w.state === "pose") {
      w.timer += dt;
      if (isMocap(w.endPose) && this.fromClip(clipOf(w.endPose), dt)) k = 10;
      else {
        this.mocap.stop();
        this.fromFrame(poseFrame(isMocap(w.endPose) ? "relaxed" : (w.endPose as PoseName), this.t));
        k = 7;
      }
      if (w.timer > 2.6 / Math.sqrt(this.pace)) {
        Object.assign(w, { state: "turn", timer: 0, from: w.heading, to: w.heading + Math.PI });
        this.emit();
      }
    } else {
      w.timer += dt;
      const f = clamp(w.timer / (1.0 / Math.sqrt(this.pace)), 0, 1);
      const e = f < 0.5 ? 2 * f * f : 1 - Math.pow(-2 * f + 2, 2) / 2;
      w.heading = lerp(w.from, w.to, e);
      w.phase += dt * freq * Math.PI * 2;
      if (this.fromClip(walkClip, dt, this.pace * 0.8)) {
        this.tgt.x *= this.sway * 0.5;
        k = 18;
      } else this.fromFrame(walkFrame(w.phase, 0.45, this.sway * 0.6));
      if (f >= 1) {
        w.heading = w.to % (Math.PI * 2);
        w.state = "walk";
        w.dir = Math.cos(w.heading) > 0 ? 1 : -1;
      }
    }
    this.tgt.ry += w.heading;
    return k;
  }

  private applyRig() {
    const av = this.avatar;
    if (!av) return;
    for (const n of JOINTS) av.j[n].quaternion.copy(this.cur.q[n]);
    av.j.hips.position.y = av.d.legLen + this.cur.y;
    av.root.position.x = this.cur.x;
    av.root.rotation.y = this.cur.ry;
  }

  private frame = (now?: number) => {
    if (this.disposed) return;
    this.timer.update(now);
    const dt = Math.min(this.timer.getDelta(), 0.05);
    this.t += dt;
    let k = 6;
    if (this.mode === "strut") k = this.stepStrut(dt);
    else if (isMocap(this.pose) && this.fromClip(clipOf(this.pose), dt)) k = 12;
    else {
      if (this.mocap.playing) this.mocap.stop();
      const name: PoseName = isMocap(this.pose) ? "relaxed" : this.pose;
      this.fromFrame(poseFrame(name, this.t));
      if (POSES[name].spin) {
        this.spinAngle += dt * 0.9;
        this.tgt.ry += this.spinAngle;
      } else if (this.spinAngle) {
        this.spinAngle = wrap(this.spinAngle) * Math.exp(-dt * 4);
        if (Math.abs(this.spinAngle) < 0.002) this.spinAngle = 0;
        this.tgt.ry += this.spinAngle;
      }
    }
    const a = 1 - Math.exp(-dt * k);
    const cur = this.cur;
    for (const n of JOINTS) cur.q[n].slerp(this.tgt.q[n], a);
    let dy = this.tgt.ry - cur.ry;
    if (this.mode !== "strut") dy = wrap(dy);
    cur.ry += dy * (this.mode === "strut" ? 1 - Math.exp(-dt * 20) : a);
    cur.y = lerp(cur.y, this.tgt.y, a);
    cur.x = lerp(cur.x, this.tgt.x, a);

    const av = this.avatar;
    if (av) {
      this.applyRig();
      const prevZ = av.root.position.z;
      av.root.position.z = this.mode === "strut" ? this.walk.z : lerp(prevZ, 0, 1 - Math.exp(-dt * 3));
      const dz = av.root.position.z - prevZ;
      if (this.follow || this.mode !== "strut") {
        this.camera.position.z += dz;
        this.controls.target.z += dz;
        if (this.camAnim) {
          this.camAnim.toP.z += dz;
          this.camAnim.toT.z += dz;
        }
      }
      const z = av.root.position.z;
      this.key.position.set(1.4, 6.2, z + 4.2);
      this.key.target.position.set(0, 1, z);
    }
    if (this.camAnim) {
      const ca = this.camAnim;
      ca.t = Math.min(1, ca.t + dt * 1.6);
      const e = 1 - Math.pow(1 - ca.t, 3);
      this.camera.position.lerpVectors(ca.fromP, ca.toP, e);
      this.controls.target.lerpVectors(ca.fromT, ca.toT, e);
      if (ca.t >= 1) this.camAnim = null;
    }
    this.controls.update();
    if (av) this.post.setFocus(this.camera.position.distanceTo(new THREE.Vector3(av.root.position.x, 1.2, av.root.position.z)));
    this.post.render(dt);
    this.raf = requestAnimationFrame(this.frame);
  };
}

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

function defaultQuality(): Quality {
  if (typeof window === "undefined") return "balanced";
  const coarse = window.matchMedia?.("(pointer: coarse)").matches;
  return coarse || window.innerWidth < 900 ? "balanced" : "photo";
}
