// Shared 3D engine: renderer, camera, post-processing, tissue materials, GPU picking,
// atlas-style labels and selection. Hosts the anatomy model plus extra 3D specimens
// (skin block, scalp block, molar section, MRI slice).
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { LAYERS, LAYER, loadMeta, loadMeshes } from './data.js';
import { layoutLabels, renderLabels } from './labels.js';

// ---------- tissue palette: natural (dissection-room) colors, with atlas overrides ----------
export const CAT = {
  bone:        { color: '#e0d3b6', rough: .6, clear: .1, bump: .45, ns: 9 },
  suture:      { color: '#a99270', rough: .7, bump: .25, ns: 9 },
  enamel:      { color: '#f3efe4', rough: .14, clear: .95, clearRough: .05, bump: .04, ns: 30 },
  root:        { color: '#e0cb9c', rough: .5, bump: .15, ns: 20 },
  dentin:      { color: '#ead9b0', rough: .4, bump: .1, ns: 20 },
  cartilage:   { color: '#c9d9dc', atlas: '#bcd8e2', rough: .28, clear: .6, sheen: .3, bump: .08, ns: 6, sss: .35, sssColor: '#cfe6ff' },
  muscle:      { color: '#6c1914', atlas: '#9e322b', rough: .44, sheen: .22, sheenColor: '#ff7a64', clear: .6, clearRough: .2, bump: 1.2, ns: 8, fiber: 1, sss: .42, sssColor: '#d8321c', streak: .18 },
  tendon:      { color: '#e7dfcb', rough: .26, sheen: .5, sheenColor: '#ffffff', clear: .7, clearRough: .12, bump: .45, ns: 9, fiber: 1, streak: .08 },
  fascia:      { color: '#ddd3c2', rough: .3, opacity: .5, clear: .6, bump: .2, ns: 6, fiber: 1 },
  artery:      { color: '#8c1b17', atlas: '#c4201c', rough: .24, clear: .85, clearRough: .1, bump: .08, ns: 3, sss: .3, sssColor: '#ff3020' },
  vein:        { color: '#3c3562', atlas: '#2a4ba4', rough: .26, clear: .85, clearRough: .1, bump: .08, ns: 3, sss: .25, sssColor: '#6050c0' },
  nerve:       { color: '#e6dbbd', atlas: '#ebcf68', rough: .34, clear: .5, sheen: .4, bump: .35, ns: 14, fiber: 1, streak: .1 },
  ganglion:    { color: '#ddcca2', atlas: '#ddb24c', rough: .45, bump: .25, ns: 10 },
  cortex:      { color: '#d4ab9f', rough: .5, clear: .45, clearRough: .25, bump: .14, ns: 4, sss: .35, sssColor: '#ff9a8a' },
  whitematter: { color: '#efe6d8', rough: .5, bump: .05, ns: 4 },
  nucleus:     { color: '#b28679', rough: .55 },
  cerebellum:  { color: '#cc9a8c', rough: .5, clear: .4, bump: .3, ns: 12, sss: .3, sssColor: '#ff9a8a' },
  brainstem:   { color: '#dcc3ae', rough: .5, bump: .08, ns: 5 },
  csf:         { color: '#9cc3dc', rough: .15, opacity: .5, clear: .9 },
  choroid:     { color: '#8e2c3e', rough: .4, bump: .4, ns: 18 },
  dura:        { color: '#d2c0a0', rough: .3, opacity: .5, clear: .6, bump: .12, ns: 6, fiber: 1 },
  skin:        { color: '#d7a084', rough: .48, sheen: .5, sheenColor: '#ffd7c4', clear: .18, clearRough: .45, bump: .16, ns: 40, sss: .55, sssColor: '#ff6a4a' },
  hair:        { color: '#2a1d14', rough: .5, bump: .8, ns: 60, fiber: 1 },
  gland:       { color: '#d7b37a', atlas: '#d6aa66', rough: .5, clear: .35, bump: .7, ns: 10, sss: .3, sssColor: '#ffb070' },
  lymph:       { color: '#c9a582', atlas: '#84b157', rough: .45, clear: .3, bump: .25, ns: 10 },
  mucosa:      { color: '#cc7377', rough: .3, clear: .7, clearRough: .15, bump: .18, ns: 10, sss: .35, sssColor: '#ff5a5a' },
  tongue:      { color: '#bc5f63', rough: .45, clear: .5, bump: .6, ns: 25, sss: .35, sssColor: '#ff5a5a' },
  gingiva:     { color: '#dc8689', rough: .38, clear: .55, bump: .2, ns: 20, sss: .35, sssColor: '#ff6a6a' },
  ligament:    { color: '#d6cdb7', rough: .32, sheen: .4, clear: .4, bump: .25, ns: 9, fiber: 1 },
  disc:        { color: '#c2d6da', rough: .32, clear: .5 },
  sclera:      { color: '#f2efe9', rough: .2, clear: .9 },
  clear:       { color: '#dfeef5', rough: .04, opacity: .22, clear: 1 },
  iris:        { color: '#5a7590', rough: .4, bump: .5, ns: 30 },
  retina:      { color: '#c45c45', rough: .4 },
  sinus:       { color: '#eee3cb', rough: .5, opacity: .3 },
  other:       { color: '#cccccc', rough: .5 },
};
const NAME_COLOR = [
  [/^Thyroid gland/, '#94382e'], [/parathyroid/i, '#c47a3a'], [/hypophysis/i, '#c98b78'], [/^Pineal/, '#b88d7d'],
  [/Thalamus|Hypothalamus/, '#c9a090'], [/Corpus callosum|Fornix|commissure/i, '#f3ede2'],
  [/Lens$/, '#f0f4f6'], [/^Tympanic membrane/, '#d8cfc0'],
];
export const shared = { uDetail: { value: 1 }, uCap: { value: 0 }, uAtlas: { value: 0 } };

const NOISE_GLSL = /* glsl */`
vec3 anMod289(vec3 x){return x-floor(x*(1.0/289.0))*289.0;}
vec4 anMod289(vec4 x){return x-floor(x*(1.0/289.0))*289.0;}
vec4 anPerm(vec4 x){return anMod289(((x*34.0)+10.0)*x);}
vec4 anTIS(vec4 r){return 1.79284291400159-0.85373472095314*r;}
float anSnoise(vec3 v){
  const vec2 C=vec2(1.0/6.0,1.0/3.0); const vec4 D=vec4(0.0,0.5,1.0,2.0);
  vec3 i=floor(v+dot(v,C.yyy)); vec3 x0=v-i+dot(i,C.xxx);
  vec3 g=step(x0.yzx,x0.xyz); vec3 l=1.0-g; vec3 i1=min(g.xyz,l.zxy); vec3 i2=max(g.xyz,l.zxy);
  vec3 x1=x0-i1+C.xxx; vec3 x2=x0-i2+C.yyy; vec3 x3=x0-D.yyy;
  i=anMod289(i);
  vec4 p=anPerm(anPerm(anPerm(i.z+vec4(0.0,i1.z,i2.z,1.0))+i.y+vec4(0.0,i1.y,i2.y,1.0))+i.x+vec4(0.0,i1.x,i2.x,1.0));
  float n_=0.142857142857; vec3 ns=n_*D.wyz-D.xzx;
  vec4 j=p-49.0*floor(p*ns.z*ns.z); vec4 x_=floor(j*ns.z); vec4 y_=floor(j-7.0*x_);
  vec4 x=x_*ns.x+ns.yyyy; vec4 y=y_*ns.x+ns.yyyy; vec4 h=1.0-abs(x)-abs(y);
  vec4 b0=vec4(x.xy,y.xy); vec4 b1=vec4(x.zw,y.zw);
  vec4 s0=floor(b0)*2.0+1.0; vec4 s1=floor(b1)*2.0+1.0; vec4 sh=-step(h,vec4(0.0));
  vec4 a0=b0.xzyw+s0.xzyw*sh.xxyy; vec4 a1=b1.xzyw+s1.xzyw*sh.zzww;
  vec3 p0=vec3(a0.xy,h.x); vec3 p1=vec3(a0.zw,h.y); vec3 p2=vec3(a1.xy,h.z); vec3 p3=vec3(a1.zw,h.w);
  vec4 norm=anTIS(vec4(dot(p0,p0),dot(p1,p1),dot(p2,p2),dot(p3,p3)));
  p0*=norm.x; p1*=norm.y; p2*=norm.z; p3*=norm.w;
  vec4 m=max(0.5-vec4(dot(x0,x0),dot(x1,x1),dot(x2,x2),dot(x3,x3)),0.0); m=m*m;
  return 105.0*dot(m*m,vec4(dot(p0,x0),dot(p1,x1),dot(p2,x2),dot(p3,x3)));
}
vec3 anPerturb(vec3 surf_pos, vec3 surf_norm, vec2 dHdxy, float faceDirection){
  vec3 vSigmaX=normalize(dFdx(surf_pos.xyz)); vec3 vSigmaY=normalize(dFdy(surf_pos.xyz)); vec3 vN=surf_norm;
  vec3 R1=cross(vSigmaY,vN); vec3 R2=cross(vN,vSigmaX); float fDet=dot(vSigmaX,R1)*faceDirection;
  vec3 vGrad=sign(fDet)*(dHdxy.x*R1+dHdxy.y*R2); return normalize(abs(fDet)*surf_norm-vGrad);
}`;

// Physical material with procedural surface detail, fibre streaks, rim translucency (fake SSS)
// and flat cross-section caps when a section plane cuts the mesh.
export function makeMaterial(cat, opts = {}) {
  const p = Object.assign({}, CAT[cat] || CAT.other, opts.params || {});
  let color = opts.color || p.color;
  if (opts.name) for (const [re, c] of NAME_COLOR) if (re.test(opts.name)) { color = c; break; }
  const m = new THREE.MeshPhysicalMaterial({
    color, roughness: p.rough ?? .5, metalness: 0,
    clearcoat: p.clear || 0, clearcoatRoughness: p.clearRough ?? .3,
    sheen: p.sheen || 0, sheenRoughness: .5, sheenColor: new THREE.Color(p.sheenColor || '#ffffff'),
    transparent: p.opacity != null && p.opacity < 1, opacity: p.opacity ?? 1,
    depthWrite: !(p.opacity != null && p.opacity < 1),
    map: opts.map || null, bumpMap: opts.bumpMap || null, bumpScale: opts.bumpScale ?? 1,
  });
  const natural = new THREE.Color(color), atlas = new THREE.Color(opts.color ? color : (p.atlas || color));
  if (opts.jitter != null && (cat === 'cortex' || cat === 'muscle' || cat === 'gland' || cat === 'lymph')) {
    const j = opts.jitter; natural.offsetHSL((j - .5) * .02, (j - .5) * .06, (j - .5) * .05); atlas.offsetHSL((j - .5) * .02, (j - .5) * .06, (j - .5) * .05);
  }
  m.color.copy(natural);
  m.userData = { cat, natural, atlas, base: { opacity: m.opacity, transparent: m.transparent, depthWrite: m.depthWrite } };
  const u = {
    uNs: { value: p.ns || 0 }, uBump: { value: p.bump || 0 }, uFiber: { value: p.fiber ? 1 : 0 },
    uStreak: { value: p.streak || 0.07 }, uSss: { value: p.sss || 0 }, uSssColor: { value: new THREE.Color(p.sssColor || '#ff6040') },
    uAxis: { value: new THREE.Vector3(0, 1, 0) }, uCapOn: { value: opts.cap === false ? 0 : 1 },
  };
  m.userData.u = u;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u, shared);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vAnPos;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvAnPos = position;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vAnPos;\nuniform float uNs, uBump, uFiber, uDetail, uCap, uCapOn, uStreak, uSss;\nuniform vec3 uAxis, uSssColor;\n' + NOISE_GLSL)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float anH = 0.0; float anFade = 0.0;
        if (uNs > 0.0 && uDetail > 0.0) {
          vec3 q = vAnPos * uNs;
          if (uFiber > 0.5) { float a = dot(q, uAxis); q = q - uAxis * a + uAxis * a * 0.08; }
          anH = anSnoise(q) * 0.62 + anSnoise(q * 2.13 + 7.1) * 0.38;
          anFade = clamp(1.4 - length(fwidth(vAnPos * uNs)) * 1.5, 0.0, 1.0) * uDetail;
          diffuseColor.rgb *= 1.0 + anH * (uFiber > 0.5 ? uStreak * 1.6 : 0.07) * anFade;
        }`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        if (uNs > 0.0 && uBump > 0.0 && anFade > 0.0) {
          vec2 dH = vec2(dFdx(anH), dFdy(anH)) * uBump * 0.03 * anFade;
          normal = anPerturb(-vViewPosition, normal, dH, faceDirection);
        }`)
      .replace('#include <opaque_fragment>', `
        if (uSss > 0.0) {
          float facing = clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
          outgoingLight += diffuseColor.rgb * uSssColor * pow(1.0 - facing, 2.2) * uSss * 0.55;
          outgoingLight += diffuseColor.rgb * uSssColor * 0.035 * uSss;
        }
        #include <opaque_fragment>
        if (!gl_FrontFacing && uCap > 0.5 && uCapOn > 0.5) {
          float cn = uNs > 0.0 ? anSnoise(vAnPos * max(uNs, 6.0) * 1.3) : 0.0;
          gl_FragColor = vec4(diffuseColor.rgb * (0.7 + 0.12 * cn), diffuseColor.a);
        }`);
  };
  m.customProgramCacheKey = () => 'anat2';
  return m;
}

export function principalAxis(pos) {
  const n = pos.length / 3, step = Math.max(1, Math.floor(n / 1500));
  let cx = 0, cy = 0, cz = 0, c = 0;
  for (let i = 0; i < n; i += step) { cx += pos[i * 3]; cy += pos[i * 3 + 1]; cz += pos[i * 3 + 2]; c++; }
  cx /= c; cy /= c; cz /= c;
  let xx = 0, xy = 0, xz = 0, yy = 0, yz = 0, zz = 0;
  for (let i = 0; i < n; i += step) {
    const x = pos[i * 3] - cx, y = pos[i * 3 + 1] - cy, z = pos[i * 3 + 2] - cz;
    xx += x * x; xy += x * y; xz += x * z; yy += y * y; yz += y * z; zz += z * z;
  }
  let v = new THREE.Vector3(1, 1, 1).normalize();
  for (let k = 0; k < 20; k++) v = new THREE.Vector3(xx * v.x + xy * v.y + xz * v.z, xy * v.x + yy * v.y + yz * v.z, xz * v.x + yz * v.y + zz * v.z).normalize();
  return v;
}

const pickMat = new THREE.ShaderMaterial({
  uniforms: { uId: { value: new THREE.Color(0) } },
  vertexShader: `#include <common>\n#include <clipping_planes_pars_vertex>\nvoid main(){\n#include <begin_vertex>\n#include <project_vertex>\n#include <clipping_planes_vertex>\n}`,
  fragmentShader: `uniform vec3 uId;\n#include <clipping_planes_pars_fragment>\nvoid main(){\n#include <clipping_planes_fragment>\ngl_FragColor = vec4(uId, 1.0);\n}`,
  clipping: true, side: THREE.FrontSide,
});
pickMat.toneMapped = false;
const idColor = (i) => new THREE.Color().setRGB(((i + 1) & 255) / 255, (((i + 1) >> 8) & 255) / 255, 0, THREE.LinearSRGBColorSpace);

export const PRESETS = [
  { id: 'surface', name: 'Surface', layers: { skin: 1, hair: 1, eye: 1, teeth: 1 }, cam: 'front34', scope: 'skin' },
  { id: 'superficial', name: 'Superficial dissection', layers: { muscles: 1, arteries: 1, veins: 1, nerves: 1, glands: 1, lymph: 1, bones: 1, teeth: 1, cartilage: 1, eye: 1, ear: 1, viscera: 1, joints: 1 }, cam: 'right34', scope: 'all' },
  { id: 'vessels', name: 'Arteries & veins', layers: { arteries: 1, veins: 1, bones: .14, teeth: .6, cartilage: .4, eye: .6 }, cam: 'right34', scope: 'arteries' },
  { id: 'arteries', name: 'Arterial tree', layers: { arteries: 1, bones: .1, teeth: .4 }, cam: 'right34', scope: 'arteries' },
  { id: 'nerves', name: 'Nerves', layers: { nerves: 1, brain: .5, spinalcord: 1, bones: .14, eye: 1, ear: 1, teeth: .4 }, cam: 'right34', scope: 'nerves' },
  { id: 'muscles', name: 'Muscles', layers: { muscles: 1, bones: 1, teeth: 1, cartilage: 1, eye: 1 }, cam: 'right34', scope: 'muscles' },
  { id: 'skeleton', name: 'Skull & spine', layers: { bones: 1, teeth: 1, cartilage: 1, joints: 1 }, cam: 'front34', scope: 'bones' },
  { id: 'brain', name: 'Brain', layers: { brain: 1, spinalcord: 1, arteries: 1, nerves: 1, eye: 1 }, cam: 'right34', scope: 'brain' },
  { id: 'xray', name: 'X-ray', layers: { skin: .1, muscles: .12, bones: .2, teeth: .6, arteries: 1, veins: 1, nerves: 1, brain: .2, eye: .5, glands: .5, cartilage: .4, viscera: .3 }, cam: 'right34', scope: 'all' },
];

export class Engine {
  constructor(stage) {
    this.stage = stage;
    this.meshes = [];            // anatomy meshes by structure id
    this.extras = new Map();     // id -> extra item (specimens, MRI slice)
    this.nextExtra = 5000;
    this.layerState = Object.fromEntries(LAYERS.map(l => [l.id, { on: false, opacity: 1 }]));
    this.override = new Map();   // per-structure opacity override (teeth / branches modes)
    this.hidden = new Set();
    this.selected = -1; this.hovered = -1;
    this.labelsOn = true; this.labelScope = () => true; this.labelDensity = 26;
    this.needsRender = true; this.labelsDirty = true; this.lastMove = 0;
    this.listeners = {};
    this.labelSources = [];
  }
  on(ev, fn) { (this.listeners[ev] = this.listeners[ev] || []).push(fn); }
  emit(ev, ...a) { (this.listeners[ev] || []).forEach(f => f(...a)); }

  async init(onProgress) {
    const canvas = this.stage.querySelector('canvas');
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.mobile = window.matchMedia('(max-width: 900px)').matches || /Mobi|Android|iPhone|iPad/.test(navigator.userAgent);
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.mobile ? 2 : 1.75));
    r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.0;
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.shadowMap.enabled = !this.mobile; r.shadowMap.type = THREE.PCFSoftShadowMap;
    this.scene = new THREE.Scene();
    this.scene.background = studioBackdrop();
    const pm = new THREE.PMREMGenerator(r);
    this.scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.5;
    this.camera = new THREE.PerspectiveCamera(28, 1, 0.5, 2000);
    this.scene.add(this.camera);
    // camera-attached studio lights: key (casts shadows), fill, rim
    const key = this.key = new THREE.DirectionalLight('#fff3e6', 2.4);
    key.position.set(-30, 45, 40); key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -0.0004; key.shadow.normalBias = 0.03;
    Object.assign(key.shadow.camera, { left: -32, right: 32, top: 32, bottom: -32, near: 1, far: 500 });
    key.target.position.set(0, 0, -90);
    const fill = new THREE.DirectionalLight('#d4e2ff', 0.55); fill.position.set(50, 0, 30);
    const rim = new THREE.DirectionalLight('#ffffff', 1.2); rim.position.set(20, 40, -60);
    this.camera.add(key, key.target, fill, rim);
    this.scene.add(new THREE.HemisphereLight('#eef3f8', '#3a2a24', 0.3));
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true; this.controls.dampingFactor = 0.09;
    this.controls.zoomToCursor = true; this.controls.minDistance = 3; this.controls.maxDistance = 300;
    this.controls.addEventListener('change', () => { this.needsRender = true; this.lastMove = performance.now(); this.labelsDirty = true; this.fadeLabels(); });
    this.composer = new EffectComposer(r);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.gtao = new GTAOPass(this.scene, this.camera, 2, 2);
    this.gtao.updateGtaoMaterial({ radius: 1.4, distanceExponent: 1.4, thickness: 1.2, scale: 1.0, samples: 12 });
    this.gtao.blendIntensity = 0.9;
    const orig = this.gtao.render.bind(this.gtao);
    this.gtao.render = (...a) => { const t = this.transparentObjects(); t.forEach(m => m.visible = false); const bg = this.scene.background; this.scene.background = null; orig(...a); this.scene.background = bg; t.forEach(m => m.visible = true); };
    this.composer.addPass(this.gtao);
    this.composer.addPass(new OutputPass());
    this.aoOn = !this.mobile;
    this.pickRT = new THREE.WebGLRenderTarget(1, 1);
    this.labelRT = new THREE.WebGLRenderTarget(2, 2);
    this.groups = { anatomy: new THREE.Group() };
    this.scene.add(this.groups.anatomy);

    const [{ list, desc }, geoms] = await Promise.all([loadMeta(), loadMeshes(onProgress)]);
    this.meta = list; this.desc = desc;
    this.buildAnatomy(geoms);
    this.resize();
    new ResizeObserver(() => this.resize()).observe(this.stage);
    this.bindPointer(canvas);
    this.loop();
  }

  buildAnatomy(geoms) {
    for (let i = 0; i < geoms.length; i++) {
      const g = geoms[i], s = this.meta[i];
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(g.pos, 3));
      geo.setIndex(new THREE.BufferAttribute(g.idx, 1));
      g.groups.forEach((gr, k) => geo.addGroup(gr.start, gr.count, k));
      geo.computeVertexNormals(); geo.computeBoundingSphere(); geo.computeBoundingBox();
      const jitter = ((s.id * 2654435761) >>> 0) / 4294967296;
      const mats = s.cats.map(c => makeMaterial(c, { name: s.name, jitter }));
      if (s.cats.some(c => CAT[c] && CAT[c].fiber)) { const ax = principalAxis(g.pos); for (const m of mats) m.userData.u.uAxis.value.copy(ax); }
      const mesh = new THREE.Mesh(geo, mats.length === 1 ? mats[0] : mats);
      mesh.userData.id = i; mesh.matrixAutoUpdate = false;
      this.attachPick(mesh, i);
      if (s.layer === 'skin' || s.layer === 'hair') mesh.renderOrder = 2;
      if (s.layer === 'fascia' || s.layer === 'meninges') mesh.renderOrder = 1;
      mesh.castShadow = true; mesh.receiveShadow = true;
      this.meshes.push(mesh); this.groups.anatomy.add(mesh);
    }
    this.byLayer = {};
    for (const s of this.meta) (this.byLayer[s.layer] = this.byLayer[s.layer] || []).push(s.id);
    this.byName = new Map();
    for (const s of this.meta) { const k = s.name.toLowerCase(); (this.byName.get(k) || this.byName.set(k, []).get(k)).push(s.id); }
  }

  attachPick(mesh, id) {
    const c = idColor(id);
    mesh.onBeforeRender = (rr, sc, cam, gg, mat) => { if (mat === pickMat) { pickMat.uniforms.uId.value.copy(c); pickMat.uniformsNeedUpdate = true; } };
    mesh.layers.enable(1);
  }

  // register extra pickable meshes (specimen parts, MRI slice)
  addExtra(group, meshes, info) {
    const id = this.nextExtra++;
    const item = { id, kind: 'extra', group, ...info, meshes: [].concat(meshes) };
    for (const m of item.meshes) { m.userData.id = id; this.attachPick(m, id); m.traverse?.(o => { if (o !== m && o.isMesh) { o.userData.id = id; this.attachPick(o, id); } }); }
    this.extras.set(id, item);
    return item;
  }
  item(id) { if (id < 0) return null; if (id < this.meta.length) return { kind: 'anatomy', ...this.meta[id] }; return this.extras.get(id) || null; }
  addGroup(name) { const g = new THREE.Group(); g.visible = false; this.groups[name] = g; this.scene.add(g); return g; }
  showGroups(names) { for (const [k, g] of Object.entries(this.groups)) g.visible = names.includes(k); this.invalidate(); }

  // ---------- visibility of anatomy ----------
  meshMats(m) { return Array.isArray(m.material) ? m.material : [m.material]; }
  effectiveOpacity(id) {
    if (this.override.has(id)) return this.override.get(id);
    const L = this.layerState[this.meta[id].layer]; return L && L.on ? L.opacity : 0;
  }
  refreshVisibility() {
    for (const m of this.meshes) {
      const id = m.userData.id;
      const op = this.hidden.has(id) ? 0 : this.effectiveOpacity(id);
      const vis = op > 0.01;
      m.visible = vis;
      if (!vis) continue;
      for (const mat of this.meshMats(m)) {
        const o = Math.min(mat.userData.base.opacity, op), tr = o < 0.99;
        if (mat.transparent !== tr) mat.needsUpdate = true;
        mat.transparent = tr; mat.opacity = o; mat.depthWrite = !tr || o > 0.6;
      }
      m.castShadow = op > 0.6;
      m.layers.set(0); if (op >= 0.45) m.layers.enable(1);
    }
    this.invalidate();
    this.emit('visibility');
  }
  applyLayers(spec) {
    for (const l of LAYERS) { const v = spec[l.id]; this.layerState[l.id] = { on: v != null && v > 0, opacity: v != null && v > 0 ? v : 1 }; }
    this.hidden.clear(); this.refreshVisibility();
  }
  applyPreset(id) {
    const p = PRESETS.find(x => x.id === id); if (!p) return null;
    this.override.clear(); this.applyLayers(p.layers);
    return p;
  }
  setAtlasColors(on) {
    shared.uAtlas.value = on ? 1 : 0;
    const apply = (mat) => { if (mat.userData && mat.userData.natural) mat.color.copy(on ? mat.userData.atlas : mat.userData.natural); };
    for (const m of this.meshes) this.meshMats(m).forEach(apply);
    this.invalidate();
  }
  invalidate() { this.needsRender = true; this.labelsDirty = true; this.lastMove = performance.now(); if (this.renderer) this.renderer.shadowMap.needsUpdate = true; }
  transparentObjects() {
    const out = [];
    this.scene.traverse(o => { if (o.isMesh && o.visible) { const mats = Array.isArray(o.material) ? o.material : [o.material]; if (mats.some(m => m.transparent && m.opacity < 0.99)) out.push(o); } });
    return out;
  }

  // ---------- camera ----------
  viewDir(name) {
    const dirs = { front: [0, 0, 1], back: [0, 0, -1], right: [-1, 0, 0], left: [1, 0, 0], top: [0, 1, 0.0001], bottom: [0, -1, 0.0001], right34: [-0.82, 0.12, 0.56], front34: [-0.45, 0.1, 0.89], high34: [-0.55, 0.55, 0.63] };
    return new THREE.Vector3(...(dirs[name] || dirs.front)).normalize();
  }
  setCamera(name, animate = true, target = new THREE.Vector3(0, 1.5, 1.5), dist = 92) {
    this.flyTo(target, target.clone().add(this.viewDir(name).multiplyScalar(dist)), animate);
  }
  flyTo(target, pos, animate = true) {
    if (!animate) { this.controls.target.copy(target); this.camera.position.copy(pos); this.controls.update(); this.invalidate(); return; }
    const t0 = performance.now(), dur = 700, fromT = this.controls.target.clone(), fromP = this.camera.position.clone();
    this.anim = (now) => {
      let k = Math.min(1, (now - t0) / dur); k = k < .5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
      this.controls.target.lerpVectors(fromT, target, k); this.camera.position.lerpVectors(fromP, pos, k); this.controls.update();
      if (k >= 1) this.anim = null;
    };
  }
  frameBox(box, dirName, pad = 1.25, animate = true) {
    const c = box.getCenter(new THREE.Vector3()), r = Math.max(1, box.getSize(new THREE.Vector3()).length() / 2);
    const fov = THREE.MathUtils.degToRad(this.camera.fov / 2);
    const fit = Math.min(fov, Math.atan(Math.tan(fov) * this.camera.aspect));
    const dist = r * pad / Math.sin(fit);
    const dir = dirName ? this.viewDir(dirName) : this.camera.position.clone().sub(this.controls.target).normalize();
    this.flyTo(c, c.clone().add(dir.multiplyScalar(dist)), animate);
  }
  focusIds(ids, animate = true, pad = 1.6, dirName = null) {
    const box = new THREE.Box3();
    for (const id of ids) {
      if (id < this.meta.length) { const m = this.meshes[id]; if (m) box.union(m.geometry.boundingBox); }
      else { const it = this.extras.get(id); if (it) for (const m of it.meshes) box.expandByObject(m); }
    }
    if (!box.isEmpty()) this.frameBox(box, dirName, pad, animate);
  }

  // ---------- section plane (global) ----------
  setClipPlane(plane) {
    const r = this.renderer;
    if (!plane) {
      r.clippingPlanes = []; shared.uCap.value = 0;
      this.scene.traverse(o => { if (o.isMesh && o.material) [].concat(o.material).forEach(m => { if (m.userData && m.userData.cat && m.side !== THREE.FrontSide) { m.side = THREE.FrontSide; m.needsUpdate = true; } }); });
      pickMat.side = THREE.FrontSide;
    } else {
      r.clippingPlanes = [plane]; shared.uCap.value = 1;
      this.scene.traverse(o => { if (o.isMesh && o.material) [].concat(o.material).forEach(m => { if (m.userData && m.userData.cat && m.side !== THREE.DoubleSide) { m.side = THREE.DoubleSide; m.needsUpdate = true; } }); });
      pickMat.side = THREE.DoubleSide;
    }
    this.invalidate();
  }

  // ---------- picking ----------
  renderPick(target, x, y) {
    const r = this.renderer, cam = this.camera;
    if (x != null) cam.setViewOffset(this.width, this.height, Math.round(x), Math.round(y), 1, 1);
    cam.layers.set(1);
    const bg = this.scene.background; this.scene.background = null;
    const sm = r.shadowMap.enabled; r.shadowMap.enabled = false;
    this.scene.overrideMaterial = pickMat;
    r.setRenderTarget(target); r.setClearColor(0x000000, 0); r.clear(); r.render(this.scene, cam); r.setRenderTarget(null);
    this.scene.overrideMaterial = null; this.scene.background = bg; r.shadowMap.enabled = sm; cam.layers.set(0);
    if (x != null) cam.clearViewOffset();
  }
  pickAt(x, y) {
    this.renderPick(this.pickRT, x, y);
    const px = new Uint8Array(4);
    this.renderer.readRenderTargetPixels(this.pickRT, 0, 0, 1, 1, px);
    return (px[0] | (px[1] << 8)) - 1;
  }

  // ---------- labels ----------
  fadeLabels() { const svg = this.labelSvg; if (svg && svg.style.opacity !== '0') svg.style.opacity = '0'; }
  computeLabels() {
    const svg = this.labelSvg; if (!svg) return;
    if (!this.labelsOn) { svg.textContent = ''; return; }
    const W = Math.max(2, Math.floor(this.width / 2)), H = Math.max(2, Math.floor(this.height / 2));
    if (this.labelRT.width !== W || this.labelRT.height !== H) this.labelRT.setSize(W, H);
    this.renderPick(this.labelRT);
    const buf = new Uint8Array(W * H * 4);
    this.renderer.readRenderTargetPixels(this.labelRT, 0, 0, W, H, buf);
    const stats = new Map();
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 4, id = (buf[o] | (buf[o + 1] << 8)) - 1;
      if (id < 0) continue;
      let s = stats.get(id); if (!s) { s = { n: 0, sx: 0, sy: 0, best: 1e18, bx: 0, by: 0 }; stats.set(id, s); }
      s.n++; s.sx += x; s.sy += y;
    }
    const cands = [];
    for (const [id, s] of stats) {
      if (s.n < 14) continue;
      const it = this.item(id); if (!it || it.nolabel || !this.labelScope(it)) continue;
      s.cx = s.sx / s.n; s.cy = s.sy / s.n; cands.push([id, s]);
    }
    const map = new Map(cands);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 4, id = (buf[o] | (buf[o + 1] << 8)) - 1;
      const s = map.get(id); if (!s) continue;
      const d = (x - s.cx) ** 2 + (y - s.cy) ** 2;
      if (d < s.best) { s.best = d; s.bx = x; s.by = y; }
    }
    const sx2 = this.width / W, sy2 = this.height / H;
    let items = cands.map(([id, s]) => {
      const it = this.item(id);
      let w = s.n;
      if (it.kind === 'anatomy') { const cy = (it.min[1] + it.max[1]) / 2; if (cy < -15.5) w *= 0.25; if (it.layer === 'skin') w *= 0.5; }
      if (it.weight) w *= it.weight;
      return { id, text: this.labelText ? this.labelText(it) : it.name, ax: (s.bx + .5) * sx2, ay: this.height - (s.by + .5) * sy2, weight: w };
    });
    // extra label sources (e.g. structures on the MRI slice), visibility-checked against the pick buffer
    for (const src of this.labelSources) {
      for (const c of src()) {
        const p = c.world.clone().project(this.camera);
        if (p.z > 1) continue;
        const sx = (p.x + 1) / 2 * this.width, sy = (1 - p.y) / 2 * this.height;
        const bx = Math.floor(sx / sx2), by = Math.floor((this.height - sy) / sy2);
        if (bx < 0 || by < 0 || bx >= W || by >= H) continue;
        const o = (by * W + bx) * 4, id = (buf[o] | (buf[o + 1] << 8)) - 1;
        if (id !== c.pickId) continue;
        items.push({ id: c.id, text: c.text, ax: sx, ay: sy, weight: c.weight });
      }
    }
    items.sort((a, b) => b.weight - a.weight);
    const seen = new Set();
    items = items.filter(i => { const k = i.text; if (seen.has(k)) return false; seen.add(k); return true; });
    const placed = layoutLabels(items, this.width, this.height, { max: this.labelDensity, gap: this.width < 600 ? 15 : 17, margin: 10, top: 14, bottom: this.labelBottom || 24 });
    renderLabels(svg, placed, this.selected, (id) => this.select(id, { focus: false, from: 'label' }));
  }

  // ---------- selection ----------
  setHighlight(id, on, kind) {
    const col = kind === 'sel' ? 0x5a3200 : 0x16303e;
    const apply = (mat) => { if (mat.emissive) { mat.emissive.setHex(on ? col : 0); mat.emissiveIntensity = on ? 1 : 0; } };
    if (id < 0) return;
    if (id < this.meta.length) { const m = this.meshes[id]; if (m) this.meshMats(m).forEach(apply); }
    else { const it = this.extras.get(id); if (it) it.meshes.forEach(m => m.traverse(o => { if (o.isMesh) [].concat(o.material).forEach(apply); })); }
    this.needsRender = true;
  }
  hover(id) {
    if (id === this.hovered) return;
    if (this.hovered >= 0 && this.hovered !== this.selected) this.setHighlight(this.hovered, false);
    this.hovered = id;
    if (id >= 0 && id !== this.selected && !(this.extras.get(id) || {}).nohighlight) this.setHighlight(id, true, 'hover');
  }
  select(id, opts = {}) {
    if (this.selected >= 0) this.setHighlight(this.selected, false);
    this.selected = id;
    if (id >= 0 && id < this.meta.length && opts.reveal !== false) {
      if (this.effectiveOpacity(id) < 0.3) {
        if (this.override.has(id)) this.override.set(id, 1);
        else { const L = this.layerState[this.meta[id].layer]; L.on = true; L.opacity = 1; }
      }
      this.hidden.delete(id); this.refreshVisibility();
    }
    if (id >= 0 && !(this.extras.get(id) || {}).nohighlight) this.setHighlight(id, true, 'sel');
    if (id >= 0 && opts.focus) this.focusIds([id], true, 2.6);
    this.labelsDirty = true; this.lastMove = performance.now() - 1000;
    this.emit('select', id, opts);
  }

  bindPointer(canvas) {
    let down = null, pending = null;
    canvas.addEventListener('pointerdown', e => { down = { x: e.clientX, y: e.clientY }; });
    canvas.addEventListener('pointerup', e => {
      if (!down) return;
      if (Math.hypot(e.clientX - down.x, e.clientY - down.y) < 6 && e.button === 0) {
        const rect = canvas.getBoundingClientRect();
        const x = e.clientX - rect.left, y = e.clientY - rect.top;
        const id = this.pickAt(x, y);
        const res = this.resolve(id, x, y);
        if (res && res.redirect != null) this.select(res.redirect, { from: 'click', resolved: res }); else this.select(id, { from: 'click' });
      }
      down = null;
    });
    canvas.addEventListener('dblclick', e => {
      const rect = canvas.getBoundingClientRect();
      const id = this.pickAt(e.clientX - rect.left, e.clientY - rect.top);
      if (id >= 0 && !(this.extras.get(id) || {}).nofocus) { this.select(id); this.focusIds([id], true, 2.6); }
    });
    canvas.addEventListener('pointermove', e => {
      if (e.pointerType !== 'mouse' || e.buttons) { this.emit('hover', null); return; }
      pending = e;
      if (this._hoverRaf) return;
      this._hoverRaf = requestAnimationFrame(() => {
        this._hoverRaf = 0;
        const ev = pending, rect = canvas.getBoundingClientRect();
        const x = ev.clientX - rect.left, y = ev.clientY - rect.top;
        const id = this.pickAt(x, y);
        this.hover(id);
        const res = this.resolve(id, x, y);
        this.emit('hover', id >= 0 ? { id, x, y, ...(res || {}) } : null);
      });
    });
    canvas.addEventListener('pointerleave', () => { this.hover(-1); this.emit('hover', null); });
  }
  // let a specimen translate a pick (e.g. MRI slice pixel -> structure under it)
  resolve(id, x, y) {
    const it = id >= this.meta.length ? this.extras.get(id) : null;
    if (it && it.resolve) {
      const ndc = new THREE.Vector2(x / this.width * 2 - 1, -(y / this.height) * 2 + 1);
      return it.resolve(ndc, this.camera);
    }
    return null;
  }

  resize() {
    const r = this.stage.getBoundingClientRect();
    this.width = Math.max(1, Math.floor(r.width)); this.height = Math.max(1, Math.floor(r.height));
    this.renderer.setSize(this.width, this.height, false);
    this.composer.setSize(this.width, this.height);
    this.camera.aspect = this.width / this.height; this.camera.updateProjectionMatrix();
    this.invalidate();
  }

  setShadows(on) { this.renderer.shadowMap.enabled = on; this.scene.traverse(o => { if (o.material) [].concat(o.material).forEach(m => m.needsUpdate = true); }); this.invalidate(); }

  loop() {
    const tick = (now) => {
      requestAnimationFrame(tick);
      if (this.anim) this.anim(now);
      this.controls.update();
      if (this.needsRender) {
        this.needsRender = false;
        if (this.aoOn) this.composer.render(); else this.renderer.render(this.scene, this.camera);
      }
      if (this.labelsDirty && now - this.lastMove > 160 && !this.anim) {
        this.labelsDirty = false;
        this.computeLabels();
        if (this.labelSvg) this.labelSvg.style.opacity = '1';
      }
    };
    requestAnimationFrame(tick);
  }
}

function studioBackdrop() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 512;
  const g = c.getContext('2d');
  const rg = g.createRadialGradient(256, 210, 20, 256, 256, 380);
  rg.addColorStop(0, '#2a3038'); rg.addColorStop(.55, '#12161b'); rg.addColorStop(1, '#050607');
  g.fillStyle = rg; g.fillRect(0, 0, 512, 512);
  // fine grain to avoid banding
  const d = g.getImageData(0, 0, 512, 512);
  for (let i = 0; i < d.data.length; i += 4) { const n = (Math.random() - .5) * 4; d.data[i] += n; d.data[i + 1] += n; d.data[i + 2] += n; }
  g.putImageData(d, 0, 0);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
