import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { clamp, lerp } from "@/lib/utils";
import { buildAvatar, disposeAvatar, dressAvatar, JOINTS, type Avatar } from "./avatar";
import { FabricLibrary } from "./fabric";
import { END_POSES, POSES, poseFrame, walkFrame, emptyFrame, type PoseFrame } from "./motion";
import type { Body, Item, Mode, PoseName, Slot, StageName, ViewName } from "./types";

export interface EngineStatus {
  mode: Mode;
  label: string;
}

const STAGES: Record<StageName, {
  bg: string; floor: string; runway: string; hemi: number; key: number; keyCol: string;
  rimL: string; rimR: string; fog: [number, number]; edges: boolean; back: string; slit: string; exposure: number;
}> = {
  runway: { bg: "#09090b", floor: "#0b0b0d", runway: "#1c1c21", hemi: 1.4, key: 6.5, keyCol: "#fff7ee", rimL: "#9fb4ff", rimR: "#ffd9c2", fog: [9, 22], edges: true, back: "#111114", slit: "#27272a", exposure: 1.0 },
  studio: { bg: "#3f3f46", floor: "#52525b", runway: "#5c5c66", hemi: 3.0, key: 3.8, keyCol: "#ffffff", rimL: "#e4e4e7", rimR: "#e4e4e7", fog: [10, 30], edges: false, back: "#52525b", slit: "#5c5c66", exposure: 0.95 },
  golden: { bg: "#1c130d", floor: "#2a1c12", runway: "#3a2718", hemi: 1.7, key: 7.2, keyCol: "#ffb36b", rimL: "#6f7dff", rimR: "#ff8a4c", fog: [8, 24], edges: true, back: "#2a1c12", slit: "#4a2e18", exposure: 1.05 },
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

export class StrutEngine {
  onStatus?: (s: EngineStatus) => void;

  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(32, 1, 0.05, 60);
  private controls: OrbitControls;
  private fabrics = new FabricLibrary();
  private avatar: Avatar | null = null;
  private body: Body | null = null;
  private outfit: Partial<Record<Slot, Item | null>> = {};
  private raf = 0;
  private clock = new THREE.Clock();
  private ro: ResizeObserver;
  private disposed = false;

  private hemi: THREE.HemisphereLight;
  private key: THREE.DirectionalLight;
  private rimL: THREE.DirectionalLight;
  private rimR: THREE.DirectionalLight;
  private floorMat: THREE.MeshStandardMaterial;
  private runwayMat: THREE.MeshStandardMaterial;
  private backMat: THREE.MeshStandardMaterial;
  private slitMat: THREE.MeshBasicMaterial;
  private edges = new THREE.Group();

  private mode: Mode = "pose";
  private pose: PoseName = "contrapposto";
  private t = 0;
  private pace = 1;
  private sway = 1;
  private follow = true;
  private spinAngle = 0;
  private walk = { z: 0, heading: 0, phase: 0, state: "walk" as WalkState, dir: 1, timer: 0, endIdx: 0, endPose: "handhip" as PoseName, from: 0, to: 0 };
  private cur: PoseFrame = emptyFrame();
  private camAnim: { t: number; fromP: THREE.Vector3; fromT: THREE.Vector3; toP: THREE.Vector3; toT: THREE.Vector3 } | null = null;

  constructor(private canvas: HTMLCanvasElement, private container: HTMLElement) {
    const r = (this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true }));
    r.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFSoftShadowMap;

    this.scene.background = new THREE.Color("#09090b");
    this.scene.fog = new THREE.Fog("#09090b", 9, 22);
    this.camera.position.set(...VIEWS.front.pos);

    const c = (this.controls = new OrbitControls(this.camera, canvas));
    c.target.set(0, 1, 0);
    c.enableDamping = true;
    c.dampingFactor = 0.08;
    c.minDistance = 1.4;
    c.maxDistance = 11;
    c.maxPolarAngle = Math.PI * 0.53;
    c.enablePan = false;

    this.hemi = new THREE.HemisphereLight("#c7cbe0", "#1a1a1f", 1.4);
    this.key = new THREE.DirectionalLight("#fff7ee", 6.5);
    this.key.castShadow = true;
    this.key.shadow.mapSize.set(2048, 2048);
    this.key.shadow.bias = -0.0004;
    this.key.shadow.normalBias = 0.02;
    const sc = this.key.shadow.camera;
    sc.left = -1.6; sc.right = 1.6; sc.top = 2.4; sc.bottom = -0.4; sc.near = 1; sc.far = 14;
    this.rimL = new THREE.DirectionalLight("#9fb4ff", 2.8);
    this.rimL.position.set(-3, 3, -4);
    this.rimR = new THREE.DirectionalLight("#ffd9c2", 1.9);
    this.rimR.position.set(3, 2.5, -3);
    const fill = new THREE.DirectionalLight("#ffffff", 1.1);
    fill.position.set(-2, 2, 4);
    this.scene.add(this.hemi, this.key, this.key.target, this.rimL, this.rimR, fill);

    this.floorMat = new THREE.MeshStandardMaterial({ color: "#0b0b0d", roughness: 0.95 });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), this.floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.runwayMat = new THREE.MeshStandardMaterial({ color: "#1c1c21", roughness: 0.32, metalness: 0.15 });
    const runway = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.04, 16), this.runwayMat);
    runway.position.set(0, 0.02, -3.2);
    runway.receiveShadow = true;
    const edgeMat = new THREE.MeshBasicMaterial({ color: "#d4d4d8" });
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
    this.backMat = new THREE.MeshStandardMaterial({ color: "#111114", roughness: 0.9 });
    const back = new THREE.Mesh(new THREE.PlaneGeometry(9, 5), this.backMat);
    back.position.set(0, 2.5, -11.2);
    this.slitMat = new THREE.MeshBasicMaterial({ color: "#27272a" });
    const slit = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 3.2), this.slitMat);
    slit.position.set(0, 1.6, -11.18);
    this.scene.add(floor, runway, this.edges, back, slit);

    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(container);
    this.resize();
    this.setStage("runway");
    this.raf = requestAnimationFrame(this.frame);
  }

  /* ---------- public API ---------- */
  setBody(b: Body) {
    this.body = b;
    this.rebuild();
  }

  setOutfit(outfit: Partial<Record<Slot, Item | null>>) {
    this.outfit = outfit;
    if (this.avatar) dressAvatar(this.avatar, this.fabrics, outfit);
  }

  setPose(p: PoseName) {
    this.pose = p;
    this.setMode("pose");
  }

  setMode(mode: Mode) {
    const w = this.walk;
    if (mode === "strut" && this.mode !== "strut") {
      const z = this.avatar ? this.avatar.root.position.z : 0;
      this.cur.ry = Math.atan2(Math.sin(this.cur.ry), Math.cos(this.cur.ry));
      Object.assign(w, { z, phase: 0, timer: 0, heading: this.cur.ry, from: this.cur.ry });
      if (z > -0.5) Object.assign(w, { state: "turn", to: Math.PI, dir: -1 });
      else Object.assign(w, { state: "walk", dir: 1, heading: 0 });
    }
    if (mode !== "strut" && this.mode === "strut") {
      this.cur.ry = Math.atan2(Math.sin(this.cur.ry), Math.cos(this.cur.ry));
      this.spinAngle = 0;
    }
    this.mode = mode;
    this.emit();
  }

  setPace(v: number) { this.pace = clamp(v, 0.4, 2); }
  setSway(v: number) { this.sway = clamp(v, 0, 2); }
  setFollow(v: boolean) { this.follow = v; }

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
    this.renderer.render(this.scene, this.camera);
    return this.canvas.toDataURL("image/png");
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.ro.disconnect();
    this.controls.dispose();
    if (this.avatar) disposeAvatar(this.avatar);
    this.fabrics.dispose();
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
  private emit() {
    if (!this.onStatus) return;
    let label: string;
    if (this.mode === "strut") label = this.walk.state === "pose" ? `Strut · ${POSES[this.walk.endPose].label}` : "Strutting";
    else label = `Pose: ${POSES[this.pose].label}`;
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
    this.camera.aspect = w / h;
    this.camera.fov = w / h < 0.8 ? 40 : 32;
    this.camera.updateProjectionMatrix();
  }

  private stepStrut(dt: number): { tgt: PoseFrame; k: number } {
    const w = this.walk;
    const v = SPEED * this.pace;
    const freq = v / 1.45;
    let tgt: PoseFrame;
    if (w.state === "walk") {
      w.phase += dt * freq * Math.PI * 2;
      w.z += w.dir * v * dt;
      tgt = walkFrame(w.phase, 1, this.sway);
      if (w.dir > 0 && w.z >= FRONT_Z) {
        w.z = FRONT_Z;
        w.state = "pose";
        w.timer = 0;
        w.endPose = END_POSES[w.endIdx++ % END_POSES.length];
        this.emit();
      }
      if (w.dir < 0 && w.z <= BACK_Z) {
        w.z = BACK_Z;
        Object.assign(w, { state: "turn", timer: 0, from: w.heading, to: w.heading + Math.PI });
      }
    } else if (w.state === "pose") {
      w.timer += dt;
      tgt = poseFrame(w.endPose, this.t);
      if (w.timer > 2.4 / Math.sqrt(this.pace)) {
        Object.assign(w, { state: "turn", timer: 0, from: w.heading, to: w.heading + Math.PI });
        this.emit();
      }
    } else {
      w.timer += dt;
      const f = clamp(w.timer / (1.0 / Math.sqrt(this.pace)), 0, 1);
      const e = f < 0.5 ? 2 * f * f : 1 - Math.pow(-2 * f + 2, 2) / 2;
      w.heading = lerp(w.from, w.to, e);
      w.phase += dt * freq * Math.PI * 2;
      tgt = walkFrame(w.phase, 0.45, this.sway * 0.6);
      if (f >= 1) {
        w.heading = w.to % (Math.PI * 2);
        w.state = "walk";
        w.dir = Math.cos(w.heading) > 0 ? 1 : -1;
      }
    }
    tgt.ry += w.heading;
    return { tgt, k: w.state === "pose" ? 7 : 14 };
  }

  private applyRig() {
    const av = this.avatar;
    if (!av) return;
    for (const n of JOINTS) {
      const r = this.cur.j[n];
      av.j[n].rotation.set(r[0], r[1], r[2]);
    }
    av.j.hips.position.y = av.d.legLen + this.cur.y;
    av.root.position.x = this.cur.x;
    av.root.rotation.y = this.cur.ry;
  }

  private frame = () => {
    if (this.disposed) return;
    const dt = Math.min(this.clock.getDelta(), 0.05);
    this.t += dt;
    let tgt: PoseFrame;
    let k = 6;
    if (this.mode === "strut") ({ tgt, k } = this.stepStrut(dt));
    else {
      tgt = poseFrame(this.pose, this.t);
      if (POSES[this.pose].spin) {
        this.spinAngle += dt * 0.9;
        tgt.ry += this.spinAngle;
      } else if (this.spinAngle) {
        this.spinAngle = Math.atan2(Math.sin(this.spinAngle), Math.cos(this.spinAngle)) * Math.exp(-dt * 4);
        if (Math.abs(this.spinAngle) < 0.002) this.spinAngle = 0;
        tgt.ry += this.spinAngle;
      }
    }
    const a = 1 - Math.exp(-dt * k);
    const cur = this.cur;
    for (const n of JOINTS) {
      const c = cur.j[n], t = tgt.j[n];
      c[0] = lerp(c[0], t[0], a);
      c[1] = lerp(c[1], t[1], a);
      c[2] = lerp(c[2], t[2], a);
    }
    let dy = tgt.ry - cur.ry;
    if (this.mode !== "strut") dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    cur.ry += dy * (this.mode === "strut" ? 1 - Math.exp(-dt * 20) : a);
    cur.y = lerp(cur.y, tgt.y, a);
    cur.x = lerp(cur.x, tgt.x, a);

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
    this.renderer.render(this.scene, this.camera);
    this.raf = requestAnimationFrame(this.frame);
  };
}
