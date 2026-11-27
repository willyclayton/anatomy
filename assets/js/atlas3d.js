// 3D dissection viewer: real BodyParts3D / Z-Anatomy geometry with tissue shaders,
// GPU picking, layer controls, section plane and atlas-style leader labels.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { LAYERS, LAYER, loadMeta, loadMeshes, descriptionHTML } from './data.js';
import { layoutLabels, renderLabels } from './labels.js';

// ---------- tissue materials ----------
const CAT = {
  bone:        { color: '#e4d8bd', rough: .62, clear: .08, bump: .35, ns: 9 },
  suture:      { color: '#b49c74', rough: .7, bump: .25, ns: 9 },
  enamel:      { color: '#f7f4ec', rough: .16, clear: .9, clearRough: .06, bump: .04, ns: 30 },
  root:        { color: '#e6d1a1', rough: .5, bump: .15, ns: 20 },
  dentin:      { color: '#efdfbb', rough: .4, bump: .1, ns: 20 },
  cartilage:   { color: '#bfd7df', rough: .3, clear: .55, sheen: .3, bump: .08, ns: 6 },
  muscle:      { color: '#8e2a24', rough: .52, sheen: .45, sheenColor: '#ff8f7d', clear: .28, clearRough: .4, bump: .7, ns: 7, fiber: 1 },
  tendon:      { color: '#e8e1cf', rough: .3, sheen: .5, sheenColor: '#ffffff', clear: .5, bump: .35, ns: 9, fiber: 1 },
  fascia:      { color: '#ddd4c6', rough: .35, opacity: .55, clear: .4, bump: .15, ns: 6, fiber: 1 },
  artery:      { color: '#c4201c', rough: .26, clear: .75, clearRough: .14, bump: .06, ns: 3 },
  vein:        { color: '#2a4ba4', rough: .28, clear: .75, clearRough: .14, bump: .06, ns: 3 },
  nerve:       { color: '#ebcf68', rough: .36, clear: .45, sheen: .4, bump: .3, ns: 14, fiber: 1 },
  ganglion:    { color: '#ddb24c', rough: .45, bump: .25, ns: 10 },
  cortex:      { color: '#d8a898', rough: .55, clear: .3, bump: .12, ns: 4 },
  whitematter: { color: '#f0e9dc', rough: .5, bump: .05, ns: 4 },
  nucleus:     { color: '#a87d72', rough: .55 },
  cerebellum:  { color: '#d19a8a', rough: .55, bump: .25, ns: 12 },
  brainstem:   { color: '#e1c6b0', rough: .5, bump: .08, ns: 5 },
  csf:         { color: '#7fb3dc', rough: .2, opacity: .55, clear: .8 },
  choroid:     { color: '#a6384b', rough: .4, bump: .4, ns: 18 },
  dura:        { color: '#cbb596', rough: .35, opacity: .5, clear: .5, bump: .1, ns: 6, fiber: 1 },
  skin:        { color: '#dea486', rough: .5, sheen: .55, sheenColor: '#ffd7c4', clear: .12, clearRough: .5, bump: .12, ns: 40 },
  hair:        { color: '#2a1d14', rough: .55, bump: .7, ns: 60, fiber: 1 },
  gland:       { color: '#d6aa66', rough: .55, bump: .6, ns: 10 },
  lymph:       { color: '#84b157', rough: .45, bump: .2, ns: 10 },
  mucosa:      { color: '#d57a80', rough: .35, clear: .6, bump: .15, ns: 10 },
  tongue:      { color: '#c4646a', rough: .5, bump: .55, ns: 25 },
  gingiva:     { color: '#e28a8d', rough: .4, clear: .4, bump: .2, ns: 20 },
  ligament:    { color: '#d8d0bc', rough: .35, sheen: .4, bump: .2, ns: 9, fiber: 1 },
  disc:        { color: '#bfd6dc', rough: .35, clear: .4 },
  sclera:      { color: '#f3f1ed', rough: .22, clear: .8 },
  clear:       { color: '#dfeef5', rough: .05, opacity: .22, clear: 1 },
  iris:        { color: '#4d6e89', rough: .4, bump: .4, ns: 30 },
  retina:      { color: '#cc644b', rough: .4 },
  sinus:       { color: '#eee3cb', rough: .5, opacity: .3 },
  other:       { color: '#cccccc', rough: .5 },
};
const NAME_COLOR = [
  [/^Thyroid gland/, '#9a3a30'], [/parathyroid/i, '#c47a3a'], [/hypophysis/i, '#c98b78'], [/^Pineal/, '#b88d7d'],
  [/Thalamus|Hypothalamus/, '#c9a090'], [/Corpus callosum|Fornix|commissure/i, '#f3ede2'],
  [/Lens$/, '#f0f4f6'], [/^Tympanic membrane/, '#d8cfc0'],
];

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

const shared = { uDetail: { value: 1 }, uCap: { value: 0 } };

function makeMaterial(cat, s) {
  const p = CAT[cat] || CAT.other;
  let color = p.color;
  for (const [re, c] of NAME_COLOR) if (re.test(s.name)) { color = c; break; }
  const m = new THREE.MeshPhysicalMaterial({
    color, roughness: p.rough ?? .5, metalness: 0,
    clearcoat: p.clear || 0, clearcoatRoughness: p.clearRough ?? .3,
    sheen: p.sheen || 0, sheenRoughness: .5, sheenColor: new THREE.Color(p.sheenColor || '#ffffff'),
    transparent: p.opacity != null && p.opacity < 1, opacity: p.opacity ?? 1,
    depthWrite: !(p.opacity != null && p.opacity < 1),
  });
  // subtle per-structure tone jitter so neighbouring gyri / muscles read as separate pieces
  const j = ((s.id * 2654435761) >>> 0) / 4294967296;
  if (cat === 'cortex' || cat === 'muscle' || cat === 'gland' || cat === 'lymph') m.color.offsetHSL((j - .5) * .02, (j - .5) * .08, (j - .5) * .06);
  m.userData = { cat, base: { opacity: m.opacity, transparent: m.transparent, depthWrite: m.depthWrite } };
  const u = {
    uNs: { value: p.ns || 0 }, uBump: { value: p.bump || 0 }, uFiber: { value: p.fiber ? 1 : 0 },
    uAxis: { value: new THREE.Vector3(0, 1, 0) },
  };
  m.userData.u = u;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u, shared);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vAnPos;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvAnPos = position;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vAnPos;\nuniform float uNs, uBump, uFiber, uDetail, uCap;\nuniform vec3 uAxis;\n' + NOISE_GLSL)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float anH = 0.0; float anFade = 0.0;
        if (uNs > 0.0 && uDetail > 0.0) {
          vec3 q = vAnPos * uNs;
          if (uFiber > 0.5) { float a = dot(q, uAxis); q = q - uAxis * a + uAxis * a * 0.12; }
          anH = anSnoise(q) * 0.65 + anSnoise(q * 2.13 + 7.1) * 0.35;
          anFade = clamp(1.4 - length(fwidth(vAnPos * uNs)) * 1.6, 0.0, 1.0) * uDetail;
          diffuseColor.rgb *= 1.0 + anH * 0.07 * anFade;
        }`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        if (uNs > 0.0 && uBump > 0.0 && anFade > 0.0) {
          vec2 dH = vec2(dFdx(anH), dFdy(anH)) * uBump * 0.02 * anFade;
          normal = anPerturb(-vViewPosition, normal, dH, faceDirection);
        }`)
      .replace('#include <opaque_fragment>', `#include <opaque_fragment>
        if (!gl_FrontFacing && uCap > 0.5) { gl_FragColor = vec4(diffuseColor.rgb * 0.62, diffuseColor.a); }`);
  };
  m.customProgramCacheKey = () => 'anat';
  return m;
}

function principalAxis(pos) {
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
  for (let k = 0; k < 20; k++) {
    v = new THREE.Vector3(xx * v.x + xy * v.y + xz * v.z, xy * v.x + yy * v.y + yz * v.z, xz * v.x + yz * v.y + zz * v.z).normalize();
  }
  return v;
}

// ---------- pick material ----------
const pickMat = new THREE.ShaderMaterial({
  uniforms: { uId: { value: new THREE.Color(0) } },
  vertexShader: `#include <common>\n#include <clipping_planes_pars_vertex>\nvoid main(){\n#include <begin_vertex>\n#include <project_vertex>\n#include <clipping_planes_vertex>\n}`,
  fragmentShader: `uniform vec3 uId;\n#include <clipping_planes_pars_fragment>\nvoid main(){\n#include <clipping_planes_fragment>\ngl_FragColor = vec4(uId, 1.0);\n}`,
  clipping: true, side: THREE.FrontSide,
});
pickMat.toneMapped = false;

const PRESETS = [
  { id: 'surface', name: 'Surface', layers: { skin: 1, hair: 1, eye: 1, teeth: 1 }, cam: 'front34', scope: 'skin' },
  { id: 'superficial', name: 'Superficial dissection', layers: { muscles: 1, arteries: 1, veins: 1, nerves: 1, glands: 1, lymph: 1, bones: 1, teeth: 1, cartilage: 1, eye: 1, ear: 1, viscera: 1, joints: 1, fascia: 0 }, cam: 'right34', scope: 'all' },
  { id: 'vessels', name: 'Arteries & veins', layers: { arteries: 1, veins: 1, bones: .14, teeth: .6, cartilage: .4, eye: .6 }, cam: 'right34', scope: 'arteries' },
  { id: 'arteries', name: 'Arterial tree', layers: { arteries: 1, bones: .1, teeth: .4 }, cam: 'right34', scope: 'arteries' },
  { id: 'nerves', name: 'Nerves', layers: { nerves: 1, brain: .5, spinalcord: 1, bones: .14, eye: 1, ear: 1, teeth: .4 }, cam: 'right34', scope: 'nerves' },
  { id: 'muscles', name: 'Muscles', layers: { muscles: 1, bones: 1, teeth: 1, cartilage: 1, eye: 1, fascia: 0 }, cam: 'right34', scope: 'muscles' },
  { id: 'skeleton', name: 'Skull & teeth', layers: { bones: 1, teeth: 1, cartilage: 1, joints: 1 }, cam: 'front34', scope: 'bones' },
  { id: 'teeth', name: 'Dentition', layers: { teeth: 1, bones: .18 }, cam: 'front', scope: 'teeth', focus: 'teeth' },
  { id: 'brain', name: 'Brain', layers: { brain: 1, spinalcord: 1, arteries: 1, nerves: 1, eye: 1 }, cam: 'right34', scope: 'brain' },
  { id: 'xray', name: 'X-ray', layers: { skin: .1, muscles: .12, bones: .2, teeth: .6, arteries: 1, veins: 1, nerves: 1, brain: .2, eye: .5, glands: .5, cartilage: .4, viscera: .3 }, cam: 'right34', scope: 'all' },
];

export class Atlas3D {
  constructor(root, opts = {}) {
    this.root = root;
    this.onSelect = opts.onSelect || (() => {});
    this.meshes = [];
    this.layerState = Object.fromEntries(LAYERS.map(l => [l.id, { on: false, opacity: 1 }]));
    this.hidden = new Set();
    this.selected = -1; this.hovered = -1;
    this.labelsOn = true; this.labelScope = 'all'; this.labelDensity = 26;
    this.clip = { axis: 'none', pos: 0, flip: false };
    this.needsRender = true; this.labelsDirty = true; this.lastMove = 0;
  }

  async init() {
    const canvas = this.root.querySelector('#c3d');
    this.stage = this.root.querySelector('#stage3d');
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.05;
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.localClippingEnabled = false;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#04070a');
    const pm = new THREE.PMREMGenerator(r);
    this.scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.45;
    const key = new THREE.DirectionalLight('#fff4e8', 2.1); key.position.set(-40, 60, 70);
    const fill = new THREE.DirectionalLight('#cfe0ff', 0.55); fill.position.set(60, 10, 40);
    const rim = new THREE.DirectionalLight('#ffffff', 1.1); rim.position.set(10, 40, -80);
    const hemi = new THREE.HemisphereLight('#e8eef5', '#3a2a24', 0.35);
    this.scene.add(key, fill, rim, hemi);
    this.camera = new THREE.PerspectiveCamera(28, 1, 1, 2000);
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true; this.controls.dampingFactor = 0.09;
    this.controls.zoomToCursor = true; this.controls.minDistance = 6; this.controls.maxDistance = 260;
    this.controls.addEventListener('change', () => { this.needsRender = true; this.lastMove = performance.now(); this.labelsDirty = true; this.hideLabelsWhileMoving(); });

    // post-processing
    this.composer = new EffectComposer(r);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.gtao = new GTAOPass(this.scene, this.camera, 2, 2);
    this.gtao.updateGtaoMaterial({ radius: 1.6, distanceExponent: 1.4, thickness: 1.2, scale: 1.0, samples: 12 });
    this.gtao.blendIntensity = 0.85;
    const origRender = this.gtao.render.bind(this.gtao);
    this.gtao.render = (...a) => { const t = this.transparentMeshes(); t.forEach(m => m.visible = false); origRender(...a); t.forEach(m => m.visible = true); };
    this.composer.addPass(this.gtao);
    this.composer.addPass(new OutputPass());
    this.aoOn = window.matchMedia('(min-width: 900px)').matches;
    this.root.querySelector('#quality-ao').checked = this.aoOn;
    this.pickRT = new THREE.WebGLRenderTarget(1, 1);
    this.labelRT = new THREE.WebGLRenderTarget(2, 2);

    const loadEl = this.root.querySelector('#load3d');
    const bar = loadEl.querySelector('.bar i');
    try {
      const [{ list, desc }, geoms] = await Promise.all([loadMeta(), loadMeshes(p => bar.style.width = (p * 100).toFixed(0) + '%')]);
      this.meta = list; this.desc = desc;
      this.build(geoms);
    } catch (e) {
      loadEl.classList.add('err'); loadEl.querySelector('p').textContent = 'The model could not load: ' + e.message + '. Reload the page to try again.';
      throw e;
    }
    loadEl.hidden = true;
    this.buildUI();
    this.resize();
    new ResizeObserver(() => this.resize()).observe(this.stage);
    this.bindPointer(canvas);
    this.applyPreset('superficial', false);
    this.setCamera('right34', false);
    this.loop();
  }

  build(geoms) {
    this.group = new THREE.Group();
    this.scene.add(this.group);
    for (let i = 0; i < geoms.length; i++) {
      const g = geoms[i], s = this.meta[i];
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(g.pos, 3));
      geo.setIndex(new THREE.BufferAttribute(g.idx, 1));
      g.groups.forEach((gr, k) => geo.addGroup(gr.start, gr.count, k));
      geo.computeVertexNormals();
      geo.computeBoundingSphere(); geo.computeBoundingBox();
      const mats = s.cats.map(c => makeMaterial(c, s));
      if (s.cats.some(c => CAT[c] && CAT[c].fiber)) {
        const ax = principalAxis(g.pos);
        for (const m of mats) m.userData.u.uAxis.value.copy(ax);
      }
      const mesh = new THREE.Mesh(geo, mats.length === 1 ? mats[0] : mats);
      mesh.userData.id = i;
      mesh.matrixAutoUpdate = false;
      const idc = new THREE.Color(); idc.setRGB(((i + 1) & 255) / 255, (((i + 1) >> 8) & 255) / 255, 0, THREE.LinearSRGBColorSpace);
      mesh.onBeforeRender = (rr, sc, cam, gg, mat) => { if (mat === pickMat) { pickMat.uniforms.uId.value.copy(idc); pickMat.uniformsNeedUpdate = true; } };
      if (s.layer === 'skin' || s.layer === 'hair') mesh.renderOrder = 2;
      if (s.layer === 'fascia' || s.layer === 'meninges') mesh.renderOrder = 1;
      this.meshes.push(mesh);
      this.group.add(mesh);
    }
    this.byLayer = {};
    for (const s of this.meta) (this.byLayer[s.layer] = this.byLayer[s.layer] || []).push(s.id);
  }

  transparentMeshes() { return this.meshes.filter(m => m.visible && this.meshOpacity(m.userData.id) < 0.99); }
  meshMats(m) { return Array.isArray(m.material) ? m.material : [m.material]; }
  meshOpacity(id) { const s = this.meta[id]; const L = this.layerState[s.layer]; return L ? L.opacity : 1; }

  // ---------- visibility ----------
  refreshVisibility() {
    for (const m of this.meshes) {
      const id = m.userData.id, s = this.meta[id], L = this.layerState[s.layer];
      const vis = L.on && L.opacity > 0.01 && !this.hidden.has(id);
      m.visible = vis;
      if (!vis) continue;
      for (const mat of this.meshMats(m)) {
        const b = mat.userData.base;
        const op = Math.min(b.opacity, L.opacity);
        const tr = op < 0.99;
        if (mat.transparent !== tr) mat.needsUpdate = true;
        mat.transparent = tr; mat.opacity = op; mat.depthWrite = !tr || op > 0.6;
      }
      m.layers.set(0);
      if (L.opacity >= 0.45) m.layers.enable(1);
    }
    this.needsRender = true; this.labelsDirty = true; this.lastMove = performance.now();
    this.updateLayerUI();
    this.updateHiddenUI();
  }

  applyPreset(id, animate = true) {
    const p = PRESETS.find(x => x.id === id); if (!p) return;
    for (const l of LAYERS) { const v = p.layers[l.id]; this.layerState[l.id] = { on: v != null && v > 0, opacity: v != null && v > 0 ? v : 1 }; }
    this.hidden.clear();
    this.refreshVisibility();
    this.root.querySelectorAll('#presets .chip').forEach(c => c.classList.toggle('on', c.dataset.preset === id));
    if (p.scope) { this.labelScope = p.scope; const sel = this.root.querySelector('#labels-scope'); if (sel) sel.value = p.scope; }
    if (p.focus === 'teeth') this.focusIds(this.byLayer.teeth, animate, 1.25);
    else if (animate) this.setCamera(p.cam, true);
  }

  // ---------- camera ----------
  setCamera(name, animate = true) {
    const T = new THREE.Vector3(0, 1.5, 1.5);
    const D = 92;
    const dirs = {
      front: [0, 0, 1], back: [0, 0, -1], right: [-1, 0, 0], left: [1, 0, 0], top: [0, 1, 0.0001], bottom: [0, -1, 0.0001],
      right34: [-0.82, 0.12, 0.56], front34: [-0.45, 0.1, 0.89],
    };
    const d = new THREE.Vector3(...(dirs[name] || dirs.front)).normalize();
    this.flyTo(T, T.clone().add(d.multiplyScalar(D)), animate);
  }
  flyTo(target, pos, animate = true) {
    if (!animate) { this.controls.target.copy(target); this.camera.position.copy(pos); this.controls.update(); this.needsRender = true; return; }
    const t0 = performance.now(), dur = 650;
    const fromT = this.controls.target.clone(), fromP = this.camera.position.clone();
    this.anim = (now) => {
      let k = Math.min(1, (now - t0) / dur); k = k < .5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
      this.controls.target.lerpVectors(fromT, target, k);
      this.camera.position.lerpVectors(fromP, pos, k);
      this.controls.update();
      if (k >= 1) this.anim = null;
    };
  }
  focusIds(ids, animate = true, pad = 1.6) {
    const box = new THREE.Box3();
    for (const id of ids) { const m = this.meshes[id]; if (m) box.union(m.geometry.boundingBox); }
    if (box.isEmpty()) return;
    const c = box.getCenter(new THREE.Vector3()), r = Math.max(2.2, box.getSize(new THREE.Vector3()).length() / 2);
    const dist = r * pad / Math.sin(THREE.MathUtils.degToRad(this.camera.fov / 2));
    const dir = this.camera.position.clone().sub(this.controls.target).normalize();
    this.flyTo(c, c.clone().add(dir.multiplyScalar(dist)), animate);
  }

  // ---------- section plane ----------
  setClip(axis, pos = this.clip.pos, flip = this.clip.flip) {
    this.clip = { axis, pos, flip };
    const r = this.renderer;
    if (axis === 'none') {
      r.clippingPlanes = []; shared.uCap.value = 0;
      for (const m of this.meshes) for (const mat of this.meshMats(m)) if (mat.side !== THREE.FrontSide) { mat.side = THREE.FrontSide; mat.needsUpdate = true; }
      pickMat.side = THREE.FrontSide;
    } else {
      const n = new THREE.Vector3(axis === 'x' ? 1 : 0, axis === 'y' ? 1 : 0, axis === 'z' ? 1 : 0);
      const ext = { x: [-15.5, 15.5], y: [-19.4, 19.6], z: [-13.5, 12] }[axis];
      const v = ext[0] + (pos + 1) / 2 * (ext[1] - ext[0]);
      if (flip) n.negate();
      const plane = new THREE.Plane(n.clone().negate(), flip ? -v : v);
      r.clippingPlanes = [plane]; shared.uCap.value = 1;
      for (const m of this.meshes) for (const mat of this.meshMats(m)) if (mat.side !== THREE.DoubleSide) { mat.side = THREE.DoubleSide; mat.needsUpdate = true; }
      pickMat.side = THREE.DoubleSide;
    }
    this.needsRender = true; this.labelsDirty = true; this.lastMove = performance.now();
  }

  // ---------- picking ----------
  pickAt(x, y) {
    const r = this.renderer, cam = this.camera;
    const w = this.width, h = this.height;
    cam.setViewOffset(w, h, Math.round(x), Math.round(y), 1, 1);
    cam.layers.set(1);
    const prevBg = this.scene.background; this.scene.background = null;
    this.scene.overrideMaterial = pickMat;
    r.setRenderTarget(this.pickRT); r.setClearColor(0x000000, 0); r.clear(); r.render(this.scene, cam);
    r.setRenderTarget(null);
    this.scene.overrideMaterial = null; this.scene.background = prevBg; cam.layers.set(0); cam.clearViewOffset();
    const px = new Uint8Array(4);
    r.readRenderTargetPixels(this.pickRT, 0, 0, 1, 1, px);
    return (px[0] | (px[1] << 8)) - 1;
  }

  labelBuffer() {
    const r = this.renderer, cam = this.camera;
    const W = Math.max(2, Math.floor(this.width / 2)), H = Math.max(2, Math.floor(this.height / 2));
    if (this.labelRT.width !== W || this.labelRT.height !== H) this.labelRT.setSize(W, H);
    cam.layers.set(1);
    const prevBg = this.scene.background; this.scene.background = null;
    this.scene.overrideMaterial = pickMat;
    r.setRenderTarget(this.labelRT); r.setClearColor(0x000000, 0); r.clear(); r.render(this.scene, cam);
    r.setRenderTarget(null);
    this.scene.overrideMaterial = null; this.scene.background = prevBg; cam.layers.set(0);
    const buf = new Uint8Array(W * H * 4);
    r.readRenderTargetPixels(this.labelRT, 0, 0, W, H, buf);
    return { buf, W, H };
  }

  computeLabels() {
    const svg = this.root.querySelector('#labels3d');
    if (!this.labelsOn) { svg.innerHTML = ''; return; }
    const { buf, W, H } = this.labelBuffer();
    const scope = this.labelScope;
    const n = this.meta.length;
    const cnt = new Uint32Array(n + 1), sx = new Float64Array(n + 1), sy = new Float64Array(n + 1);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 4, id = buf[o] | (buf[o + 1] << 8);
      if (!id) continue;
      cnt[id]++; sx[id] += x; sy[id] += y;
    }
    const inScope = (s) => scope === 'all' ? true : s.layer === scope;
    const minPx = 14;
    const cands = [];
    for (let id = 1; id <= n; id++) {
      if (cnt[id] < minPx) continue;
      const s = this.meta[id - 1];
      if (!inScope(s)) continue;
      cands.push({ id: id - 1, area: cnt[id], cx: sx[id] / cnt[id], cy: sy[id] / cnt[id], best: 1e18, bx: 0, by: 0 });
    }
    const map = new Map(cands.map(c => [c.id + 1, c]));
    // anchor = pixel of the structure nearest its visible centroid (always lies on the structure)
    for (let y = 0; y < H; y += 1) for (let x = 0; x < W; x += 1) {
      const o = (y * W + x) * 4, id = buf[o] | (buf[o + 1] << 8);
      const c = map.get(id); if (!c) continue;
      const d = (x - c.cx) ** 2 + (y - c.cy) ** 2;
      if (d < c.best) { c.best = d; c.bx = x; c.by = y; }
    }
    const sx2 = this.width / W, sy2 = this.height / H;
    // root-of-neck / thoracic structures get less label priority than head & neck ones
    for (const c of cands) { const s = this.meta[c.id]; const cy = (s.min[1] + s.max[1]) / 2; if (cy < -15.5) c.area *= 0.25; if (s.layer === 'skin' && this.labelScope === 'all') c.area *= 0.5; }
    // paired structures: label one side only (the larger visible one)
    cands.sort((a, b) => b.area - a.area);
    const seen = new Set();
    const uniq = cands.filter(c => { const k = this.meta[c.id].name; if (seen.has(k)) return false; seen.add(k); return true; });
    const items = uniq.map(c => ({
      id: c.id, text: this.meta[c.id].name, side: this.meta[c.id].side,
      ax: (c.bx + .5) * sx2, ay: this.height - (c.by + .5) * sy2, weight: c.area,
    }));
    const placed = layoutLabels(items, this.width, this.height, { max: this.labelDensity, gap: this.width < 600 ? 15 : 17, margin: 10, top: 14, bottom: 64 });
    renderLabels(svg, placed, this.selected, (id) => this.select(id, true));
    this.visibleSet = cnt;
  }

  hideLabelsWhileMoving() {
    const svg = this.root.querySelector('#labels3d');
    if (svg.style.opacity !== '0') svg.style.opacity = '0';
  }

  // ---------- selection ----------
  setHighlight(id, on, kind) {
    const m = this.meshes[id]; if (!m) return;
    const col = kind === 'sel' ? 0x5a3200 : 0x16303e;
    for (const mat of this.meshMats(m)) { mat.emissive.setHex(on ? col : 0x000000); mat.emissiveIntensity = on ? 1 : 0; }
    this.needsRender = true;
  }
  hover(id) {
    if (id === this.hovered) return;
    if (this.hovered >= 0 && this.hovered !== this.selected) this.setHighlight(this.hovered, false);
    this.hovered = id;
    if (id >= 0 && id !== this.selected) this.setHighlight(id, true, 'hover');
  }
  select(id, focus = false) {
    if (this.selected >= 0) this.setHighlight(this.selected, false);
    this.selected = id;
    if (id >= 0) {
      const s = this.meta[id];
      const L = this.layerState[s.layer];
      if (!L.on || L.opacity < 0.3) { L.on = true; L.opacity = 1; }
      this.hidden.delete(id);
      this.refreshVisibility();
      this.setHighlight(id, true, 'sel');
      if (focus) this.focusIds([id], true, 2.6);
    }
    this.renderInfo();
    this.labelsDirty = true; this.lastMove = performance.now() - 1000;
    this.onSelect(id);
  }

  renderInfo() {
    const el = this.root.querySelector('#info3d');
    const id = this.selected;
    if (id < 0) {
      el.innerHTML = `<p class="eyebrow">Selected structure</p><h2 class="info-name">Nothing selected</h2>
        <p class="muted">Click any structure in the model or a label to see its name, where it sits in the hierarchy, and a description. Double-click to zoom to it.</p>`;
      return;
    }
    const s = this.meta[id], L = LAYER[s.layer];
    const d = this.desc[s.name.toLowerCase()];
    const crumbs = s.group.filter(g => !/^(Arterial system|Venous system|Systemic arteries|Systemic veins)$/.test(g)).map(g => g.replace(/\.[lrg]$/, '')).slice(-4);
    el.innerHTML = `<p class="eyebrow">Selected structure</p>
      <h2 class="info-name">${esc(s.name)}</h2>
      <div class="row wrap"><span class="pill"><i style="background:${L.color}"></i>${esc(L.name)}</span>${s.side ? `<span class="pill">${s.side === 'L' ? 'Left side' : 'Right side'}</span>` : ''}</div>
      ${crumbs.length ? `<ol class="crumbs">${crumbs.map(c => `<li>${esc(c)}</li>`).join('')}</ol>` : ''}
      <div class="btns">
        <button class="btn primary" data-act="focus" type="button">Zoom to</button>
        <button class="btn" data-act="isolate" type="button">Isolate</button>
        <button class="btn" data-act="hide" type="button">Hide</button>
        ${this.pairOf(id) >= 0 ? '<button class="btn" data-act="pair" type="button">Other side</button>' : ''}
        <button class="btn" data-act="mri" type="button">Show on MRI</button>
      </div>
      ${d ? `<div class="desc">${descriptionHTML(d)}</div><p class="desc-src">Text adapted from Wikipedia via Z-Anatomy (CC BY-SA).</p>` : '<p class="muted small">No description is available for this structure yet.</p>'}`;
    el.querySelectorAll('[data-act]').forEach(b => b.addEventListener('click', () => {
      const a = b.dataset.act;
      if (a === 'focus') this.focusIds([id], true, 2.6);
      if (a === 'hide') { this.hidden.add(id); this.select(-1); this.refreshVisibility(); }
      if (a === 'isolate') { for (const m of this.meshes) if (m.userData.id !== id) this.hidden.add(m.userData.id); this.refreshVisibility(); this.focusIds([id], true, 2.6); }
      if (a === 'pair') { const p = this.pairOf(id); if (p >= 0) this.select(p, true); }
      if (a === 'mri') location.hash = 'mri-' + id;
    }));
  }
  pairOf(id) {
    const s = this.meta[id]; if (!s.side) return -1;
    const o = this.meta.find(x => x.name === s.name && x.side && x.side !== s.side);
    return o ? o.id : -1;
  }

  // ---------- UI ----------
  buildUI() {
    const R = this.root;
    const presets = R.querySelector('#presets');
    presets.innerHTML = PRESETS.map(p => `<button type="button" class="chip" data-preset="${p.id}">${p.name}</button>`).join('');
    presets.addEventListener('click', e => { const b = e.target.closest('[data-preset]'); if (b) this.applyPreset(b.dataset.preset); });

    const ul = R.querySelector('#layers');
    ul.innerHTML = LAYERS.map(l => `<li class="layer" data-layer="${l.id}">
      <input type="checkbox" id="ly-${l.id}" aria-label="Show ${l.name}">
      <span class="sw" style="background:${l.color}"></span>
      <label for="ly-${l.id}">${l.name}<small>${(this.byLayer[l.id] || []).length}</small></label>
      <input type="range" id="lyo-${l.id}" min="0" max="1" step="0.05" aria-label="${l.name} opacity">
    </li>`).join('');
    ul.addEventListener('input', e => {
      const li = e.target.closest('[data-layer]'); if (!li) return;
      const L = this.layerState[li.dataset.layer];
      if (e.target.type === 'checkbox') L.on = e.target.checked;
      else { L.opacity = +e.target.value; if (L.opacity > 0) L.on = true; }
      this.root.querySelectorAll('#presets .chip').forEach(c => c.classList.remove('on'));
      this.refreshVisibility();
    });
    R.querySelector('#layers-all').addEventListener('click', () => { for (const l of LAYERS) this.layerState[l.id] = { on: true, opacity: l.id === 'skin' || l.id === 'fascia' ? .25 : l.id === 'meninges' ? .4 : 1 }; this.refreshVisibility(); });

    // labels
    const scope = R.querySelector('#labels-scope');
    scope.innerHTML = `<option value="all">Everything visible</option>` + LAYERS.map(l => `<option value="${l.id}">${l.name}</option>`).join('');
    scope.value = this.labelScope;
    scope.addEventListener('change', () => { this.labelScope = scope.value; this.labelsDirty = true; this.lastMove = 0; });
    R.querySelector('#labels-on').addEventListener('change', e => { this.labelsOn = e.target.checked; this.labelsDirty = true; this.lastMove = 0; });
    R.querySelector('#labels-density').addEventListener('input', e => { this.labelDensity = +e.target.value; this.labelsDirty = true; this.lastMove = 0; });
    R.querySelector('#quality-ao').addEventListener('change', e => { this.aoOn = e.target.checked; this.needsRender = true; });
    R.querySelector('#quality-tex').addEventListener('change', e => { shared.uDetail.value = e.target.checked ? 1 : 0; this.needsRender = true; });

    // clip
    const seg = R.querySelector('#clip-axis'), pos = R.querySelector('#clip-pos'), flip = R.querySelector('#clip-flip');
    seg.addEventListener('click', e => {
      const b = e.target.closest('[data-axis]'); if (!b) return;
      seg.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
      const ax = b.dataset.axis; pos.disabled = flip.disabled = ax === 'none';
      if (ax !== 'none' && this.clip.axis === 'none') { pos.value = ax === 'x' ? 0 : ax === 'z' ? 0.05 : 0.2; }
      this.setClip(ax, +pos.value, this.clip.flip);
    });
    pos.addEventListener('input', () => this.setClip(this.clip.axis, +pos.value, this.clip.flip));
    flip.addEventListener('click', () => this.setClip(this.clip.axis, +pos.value, !this.clip.flip));

    // camera views
    R.querySelector('.views').addEventListener('click', e => { const b = e.target.closest('[data-cam]'); if (b) this.setCamera(b.dataset.cam); });
    R.querySelector('#unhide-all').addEventListener('click', () => { this.hidden.clear(); this.refreshVisibility(); });

    // search
    const input = R.querySelector('#search3d'), res = R.querySelector('#search3d-results');
    let items = [], active = 0;
    const show = () => {
      const q = input.value.trim().toLowerCase();
      if (q.length < 2) { res.hidden = true; return; }
      const terms = q.split(/\s+/);
      items = this.meta.filter(s => terms.every(t => s.label.toLowerCase().includes(t)))
        .sort((a, b) => (a.name.toLowerCase().startsWith(q) ? 0 : 1) - (b.name.toLowerCase().startsWith(q) ? 0 : 1) || a.label.length - b.label.length)
        .slice(0, 40);
      active = 0;
      res.innerHTML = items.length ? items.map((s, i) => `<li role="option" data-id="${s.id}" aria-selected="${i === 0}"><span class="sw" style="background:${LAYER[s.layer].color}"></span>${esc(s.label)}<small>${esc(LAYER[s.layer].name)}</small></li>`).join('')
        : '<li aria-disabled="true"><span class="muted">No structure matches that name.</span></li>';
      res.hidden = false;
    };
    const pick = (id) => { res.hidden = true; input.value = this.meta[id].label; this.select(id, true); this.closePanels(); };
    input.addEventListener('input', show);
    input.addEventListener('focus', show);
    input.addEventListener('keydown', e => {
      if (res.hidden) return;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault(); active = (active + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
        res.querySelectorAll('li').forEach((li, i) => li.setAttribute('aria-selected', i === active));
        res.children[active]?.scrollIntoView({ block: 'nearest' });
      } else if (e.key === 'Enter' && items[active]) pick(items[active].id);
      else if (e.key === 'Escape') res.hidden = true;
    });
    res.addEventListener('mousedown', e => { const li = e.target.closest('[data-id]'); if (li) { e.preventDefault(); pick(+li.dataset.id); } });
    input.addEventListener('blur', () => setTimeout(() => res.hidden = true, 150));
    this.updateLayerUI();
  }
  closePanels() { document.querySelectorAll('.panel.open').forEach(p => p.classList.remove('open')); document.getElementById('scrim').hidden = true; }
  updateLayerUI() {
    for (const l of LAYERS) {
      const L = this.layerState[l.id];
      const cb = this.root.querySelector('#ly-' + l.id), rg = this.root.querySelector('#lyo-' + l.id);
      if (cb) cb.checked = L.on; if (rg) rg.value = L.opacity;
    }
  }
  updateHiddenUI() {
    const el = this.root.querySelector('#hidden-count');
    el.textContent = this.hidden.size ? `${this.hidden.size} structure${this.hidden.size > 1 ? 's' : ''} hidden.` : 'No structures hidden.';
  }

  // ---------- pointer ----------
  bindPointer(canvas) {
    const tip = this.root.querySelector('#tip3d');
    let down = null, pending = null;
    canvas.addEventListener('pointerdown', e => { down = { x: e.clientX, y: e.clientY, t: performance.now() }; });
    canvas.addEventListener('pointerup', e => {
      if (!down) return;
      const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
      if (moved < 5 && e.button === 0) {
        const rect = canvas.getBoundingClientRect();
        const id = this.pickAt(e.clientX - rect.left, e.clientY - rect.top);
        this.select(id);
      }
      down = null;
    });
    canvas.addEventListener('dblclick', e => {
      const rect = canvas.getBoundingClientRect();
      const id = this.pickAt(e.clientX - rect.left, e.clientY - rect.top);
      if (id >= 0) { this.select(id); this.focusIds([id], true, 2.6); }
    });
    canvas.addEventListener('pointermove', e => {
      if (e.pointerType !== 'mouse' || e.buttons) { tip.hidden = true; return; }
      pending = e;
      if (this._hoverRaf) return;
      this._hoverRaf = requestAnimationFrame(() => {
        this._hoverRaf = 0;
        const ev = pending; const rect = canvas.getBoundingClientRect();
        const x = ev.clientX - rect.left, y = ev.clientY - rect.top;
        const id = this.pickAt(x, y);
        this.hover(id);
        if (id >= 0) {
          const s = this.meta[id];
          tip.innerHTML = `${esc(s.name)}<small>${s.side ? (s.side === 'L' ? 'Left · ' : 'Right · ') : ''}${esc(LAYER[s.layer].name)}</small>`;
          tip.style.left = x + 'px'; tip.style.top = y + 'px'; tip.hidden = false;
        } else tip.hidden = true;
      });
    });
    canvas.addEventListener('pointerleave', () => { tip.hidden = true; this.hover(-1); });
  }

  resize() {
    const r = this.stage.getBoundingClientRect();
    this.width = Math.max(1, Math.floor(r.width)); this.height = Math.max(1, Math.floor(r.height));
    this.renderer.setSize(this.width, this.height, false);
    this.composer.setSize(this.width, this.height);
    this.camera.aspect = this.width / this.height; this.camera.updateProjectionMatrix();
    this.needsRender = true; this.labelsDirty = true; this.lastMove = performance.now();
  }

  setActive(on) { this.active = on; if (on) { this.resize(); this.needsRender = true; } }

  loop() {
    const tick = (now) => {
      requestAnimationFrame(tick);
      if (!this.active) return;
      if (this.anim) this.anim(now);
      this.controls.update();
      if (this.needsRender) {
        this.needsRender = false;
        if (this.aoOn) this.composer.render(); else this.renderer.render(this.scene, this.camera);
      }
      if (this.labelsDirty && now - this.lastMove > 160 && !this.anim) {
        this.labelsDirty = false;
        this.computeLabels();
        const svg = this.root.querySelector('#labels3d'); svg.style.opacity = '1';
      }
    };
    requestAnimationFrame(tick);
  }
}

function esc(s) { return String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
