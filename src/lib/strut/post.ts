import * as THREE from "three";
import { BokehPass } from "three/examples/jsm/postprocessing/BokehPass.js";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { GTAOPass } from "three/examples/jsm/postprocessing/GTAOPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";

export type Quality = "photo" | "balanced";

/** Film-style finishing: soft vignette and fine animated grain, applied after tone mapping. */
const GradeShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    time: { value: 0 },
    grain: { value: 0.035 },
    vignette: { value: 0.28 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float time;
    uniform float grain;
    uniform float vignette;
    varying vec2 vUv;
    float rand(vec2 co) { return fract(sin(dot(co, vec2(12.9898, 78.233))) * 43758.5453); }
    void main() {
      vec4 c = texture2D(tDiffuse, vUv);
      vec2 d = vUv - 0.5;
      float v = smoothstep(0.85, 0.2, length(d) * 1.25);
      c.rgb *= mix(1.0, v, vignette);
      float n = rand(vUv * vec2(1920.0, 1080.0) + fract(time) * 100.0) - 0.5;
      c.rgb += n * grain;
      gl_FragColor = c;
    }
  `,
};

/**
 * Post-processing stack. "photo" adds ambient occlusion and depth of field on top of
 * the balanced look (bloom, tone mapping, grain and vignette).
 */
export class PostFX {
  readonly composer: EffectComposer;
  private gtao: GTAOPass;
  private bokeh: BokehPass;
  private bloom: UnrealBloomPass;
  private grade: ShaderPass;
  private t = 0;
  quality: Quality = "photo";

  constructor(private renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
    const size = renderer.getSize(new THREE.Vector2());
    const target = new THREE.WebGLRenderTarget(size.x || 1, size.y || 1, { type: THREE.HalfFloatType, samples: 4 });
    this.composer = new EffectComposer(renderer, target);
    this.composer.addPass(new RenderPass(scene, camera));

    this.gtao = new GTAOPass(scene, camera, size.x || 1, size.y || 1);
    this.gtao.output = GTAOPass.OUTPUT.Default;
    this.gtao.blendIntensity = 0.85;
    this.gtao.updateGtaoMaterial({ radius: 0.35, distanceExponent: 1.4, thickness: 1.2, scale: 1, samples: 16 });
    this.composer.addPass(this.gtao);

    this.bokeh = new BokehPass(scene, camera, { focus: 5.5, aperture: 0.0006, maxblur: 0.005 });
    this.composer.addPass(this.bokeh);

    this.bloom = new UnrealBloomPass(new THREE.Vector2(size.x || 1, size.y || 1), 0.1, 0.4, 3.0);
    this.composer.addPass(this.bloom);

    this.composer.addPass(new OutputPass());
    this.grade = new ShaderPass(GradeShader);
    this.composer.addPass(this.grade);
  }

  setQuality(q: Quality) {
    this.quality = q;
    this.gtao.enabled = q === "photo";
    this.bokeh.enabled = q === "photo";
  }

  setSize(w: number, h: number) {
    this.composer.setPixelRatio(this.renderer.getPixelRatio());
    this.composer.setSize(w, h);
  }

  /** Distance from the camera to the subject, in metres */
  setFocus(distance: number) {
    const u = this.bokeh.uniforms as unknown as Record<string, { value: number }>;
    u.focus.value = distance;
  }

  render(dt: number) {
    this.t += dt;
    (this.grade.uniforms as unknown as Record<string, { value: number }>).time.value = this.t;
    this.composer.render(dt);
  }

  dispose() {
    this.composer.dispose();
    this.gtao.dispose();
    this.bokeh.dispose();
    this.bloom.dispose();
  }
}
