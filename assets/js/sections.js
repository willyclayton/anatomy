// MRI in 3D: a synthetic T1/T2/FLAIR/CT/atlas slice rendered on a plane that cuts the 3D head.
// The anatomy is clipped at the plane so the scan sits on the cut face; every pixel resolves to a
// labeled structure from the 1 mm voxel volume.
import * as THREE from 'three';
import { LAYER, loadVolume } from './data.js';

const CLASSES = ['air', 'fat', 'marrow', 'cortical', 'tooth', 'muscle', 'tendon', 'artery', 'vein', 'nerve', 'gm', 'wm', 'csf', 'choroid',
  'skin', 'parotid', 'gland', 'thyroid', 'lymph', 'mucosa', 'tongue', 'cartilage', 'disc', 'vitreous', 'lens', 'labyrinth', 'hair'];
const CI = Object.fromEntries(CLASSES.map((c, i) => [c, i]));
const SIGNAL = {
  t1:    { air: 0, fat: .92, marrow: .58, cortical: .03, tooth: .02, muscle: .3, tendon: .06, artery: .04, vein: .14, nerve: .42, gm: .41, wm: .62, csf: .08, choroid: .45, skin: .52, parotid: .66, gland: .46, thyroid: .56, lymph: .38, mucosa: .4, tongue: .38, cartilage: .27, disc: .26, vitreous: .07, lens: .36, labyrinth: .09, hair: 0 },
  t2:    { air: 0, fat: .74, marrow: .52, cortical: .03, tooth: .02, muscle: .17, tendon: .05, artery: .03, vein: .1, nerve: .34, gm: .56, wm: .37, csf: 1, choroid: .72, skin: .38, parotid: .62, gland: .6, thyroid: .5, lymph: .62, mucosa: .76, tongue: .36, cartilage: .34, disc: .86, vitreous: .97, lens: .14, labyrinth: .96, hair: 0 },
  flair: { air: 0, fat: .6, marrow: .45, cortical: .03, tooth: .02, muscle: .2, tendon: .05, artery: .03, vein: .09, nerve: .4, gm: .62, wm: .43, csf: .05, choroid: .35, skin: .4, parotid: .55, gland: .55, thyroid: .5, lymph: .55, mucosa: .58, tongue: .4, cartilage: .33, disc: .45, vitreous: .07, lens: .2, labyrinth: .09, hair: 0 },
  ct:    { air: -1000, fat: -95, marrow: 320, cortical: 1500, tooth: 2400, muscle: 52, tendon: 85, artery: 42, vein: 40, nerve: 35, gm: 38, wm: 28, csf: 6, choroid: 40, skin: 45, parotid: -15, gland: 55, thyroid: 115, lymph: 40, mucosa: 45, tongue: 50, cartilage: 120, disc: 90, vitreous: 9, lens: 110, labyrinth: 12, hair: -1000 },
};
const TEXTURE = { fat: .05, marrow: .14, muscle: .07, gm: .03, wm: .025, gland: .1, parotid: .12, tongue: .09, lymph: .05, mucosa: .06, skin: .05, thyroid: .05, nerve: .05 };
export const SEQ = {
  t1: { name: 'T1-weighted', note: 'Fat bright, CSF dark, white matter brighter than grey. Fast-flowing arteries are black flow voids.', level: .5, width: 1 },
  t2: { name: 'T2-weighted', note: 'Water bright: CSF, vitreous, inner-ear fluid and disc nuclei light up. Grey matter is brighter than white.', level: .5, width: 1 },
  flair: { name: 'T2 FLAIR', note: 'T2 contrast with CSF nulled, so the grey/white boundary stands out.', level: .45, width: .95 },
  ct: { name: 'CT, soft-tissue window', note: 'Hounsfield units. Narrow the width or raise the level for a bone window.', level: (50 + 1000) / 3500, width: 420 / 3500 },
  atlas: { name: 'Segmentation atlas', note: 'Every voxel colored by anatomical system.', level: .5, width: 1 },
};
export const PLANES = { sag: 'Sagittal', cor: 'Coronal', ax: 'Axial' };

export class Sections {
  constructor(engine) {
    this.engine = engine;
    this.plane = 'sag'; this.seq = 't1'; this.level = .5; this.width = 1; this.flip = false;
    this.pinned = -1; this.active = false; this.density = 28;
    this.index = { sag: 0, cor: 0, ax: 0 };
  }
  async init(onProgress) {
    const E = this.engine;
    this.vol = await loadVolume(onProgress);
    const V = this.vol, NS = E.meta.length; this.NS = NS;
    this.index = { sag: Math.round(V.nx / 2) - 18, cor: Math.round(V.nz * .62), ax: Math.round(V.ny * .62) };
    this.special = {
      [V.special.fat]: { name: 'Fat', sub: 'Subcutaneous, intermuscular and orbital fat', cls: 'fat', color: '#e9d58f' },
      [V.special.csf]: { name: 'Cerebrospinal fluid', sub: 'Subarachnoid space and cisterns', cls: 'csf', color: '#6aa6d8' },
      [V.special.air]: { name: 'Air', sub: 'Nasal cavity, pharynx, oral cavity and larynx', cls: 'air', color: '#0b0b0b' },
      [V.special.sinus]: { name: 'Maxillary sinus', sub: 'Air-filled paranasal sinus', cls: 'air', color: '#1a2b2b' },
      [V.special.skin]: { name: 'Skin', sub: '', cls: 'skin', color: '#d9a184' },
    };
    const maxL = NS + 10;
    this.clsOf = new Uint8Array(maxL); this.colOf = new Uint8Array(maxL * 3);
    for (const s of E.meta) {
      const L = s.id + 1; this.clsOf[L] = CI[tissueClass(s)];
      const c = hexRgb(LAYER[s.layer].color), j = ((s.id * 2654435761) >>> 0) / 4294967296;
      for (let k = 0; k < 3; k++) this.colOf[L * 3 + k] = Math.max(0, Math.min(255, c[k] * (0.82 + j * 0.3)));
    }
    for (const [L, sp] of Object.entries(this.special)) { this.clsOf[L] = CI[sp.cls]; this.colOf.set(hexRgb(sp.color), L * 3); }
    // slice plane
    this.canvas = document.createElement('canvas');
    this.texture = new THREE.CanvasTexture(this.canvas); this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.minFilter = THREE.LinearMipmapLinearFilter; this.texture.anisotropy = 8;
    this.mat = new THREE.MeshBasicMaterial({ map: this.texture, side: THREE.DoubleSide, alphaTest: 0.5, toneMapped: false });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.mat);
    this.group = E.addGroup('mri');
    this.group.add(this.quad);
    this.item = E.addExtra('mri', this.quad, { name: 'MRI slice', nolabel: true, nohighlight: true, nofocus: true, resolve: (ndc, cam) => this.resolve(ndc, cam) });
    E.labelSources.push(() => this.active ? this.labelCandidates() : []);
    E.on('select', (id) => { if (!this.active) return; const p = id >= 0 && id < NS ? id : -1; if (p !== this.pinned) { this.pinned = p; this.update(); } });
  }
  dims(plane = this.plane) { const V = this.vol; return plane === 'sag' ? { w: V.nz, h: V.ny, n: V.nx } : plane === 'cor' ? { w: V.nx, h: V.ny, n: V.nz } : { w: V.nx, h: V.nz, n: V.ny }; }
  vox(plane, s, u, v) { const V = this.vol; if (plane === 'sag') return [s, V.ny - 1 - v, u]; if (plane === 'cor') return [u, V.ny - 1 - v, s]; return [u, s, v]; }
  world(plane, s, u, v) {
    const V = this.vol, [x, y, z] = this.vox(plane, s, u, v);
    return new THREE.Vector3(V.origin[0] + (x + .5) * V.h, V.origin[1] + (y + .5) * V.h, V.origin[2] + (z + .5) * V.h);
  }
  setActive(on) {
    this.active = on;
    this.group.visible = on;
    if (on) this.update(); else this.engine.setClipPlane(null);
  }

  update() {
    if (!this.vol) return;
    const E = this.engine, V = this.vol, plane = this.plane, s = this.index[plane];
    const { w, h } = this.dims();
    // label image
    const lab = new Uint16Array(w * h), D = V.data;
    for (let v = 0; v < h; v++) for (let u = 0; u < w; u++) { const [x, y, z] = this.vox(plane, s, u, v); lab[v * w + u] = D[x + V.nx * (z + V.nz * y)]; }
    this.cur = { lab, w, h, s };
    // image
    const SS = 2, { img, W2, H2 } = this.synth(plane, s, this.seq === 'atlas' ? 't1' : this.seq, w, h, lab, SS);
    this.canvas.width = W2; this.canvas.height = H2;
    const ctx = this.canvas.getContext('2d'), id = ctx.createImageData(W2, H2), d = id.data;
    const lo = this.level - this.width / 2, inv = 1 / Math.max(1e-4, this.width), P = this.pinned + 1;
    const at = (U, V2) => lab[Math.min(h - 1, (V2 / SS) | 0) * w + Math.min(w - 1, (U / SS) | 0)] & 0x7fff;
    for (let Vv = 0; Vv < H2; Vv++) for (let U = 0; U < W2; U++) {
      const q = Vv * W2 + U, o = q * 4, L = at(U, Vv);
      if (this.seq === 'atlas') { const g = Math.max(0, Math.min(1, img[q])) * .55 + .45; d[o] = this.colOf[L * 3] * g; d[o + 1] = this.colOf[L * 3 + 1] * g; d[o + 2] = this.colOf[L * 3 + 2] * g; }
      else { const g = Math.max(0, Math.min(1, (img[q] - lo) * inv)) * 255; d[o] = d[o + 1] = d[o + 2] = g; }
      d[o + 3] = L === 0 ? 0 : 255;
      if (P > 0 && L === P) {
        const edge = at(U + 1, Vv) !== L || at(U - 1, Vv) !== L || at(U, Vv + 1) !== L || at(U, Vv - 1) !== L, a = edge ? .95 : .25;
        d[o] = d[o] * (1 - a) + 255 * a; d[o + 1] = d[o + 1] * (1 - a) + 176 * a; d[o + 2] = d[o + 2] * (1 - a) + 60 * a;
      }
    }
    ctx.putImageData(id, 0, 0);
    this.texture.needsUpdate = true;
    // place the quad and the clip plane
    const q = this.quad, size = [w * V.h, h * V.h];
    q.geometry.dispose(); q.geometry = new THREE.PlaneGeometry(size[0], size[1]);
    q.rotation.set(0, 0, 0);
    const c = (k, n) => V.origin[k] + n * V.h / 2;
    const pos = (V.origin[{ sag: 0, cor: 2, ax: 1 }[plane]] + (s + .5) * V.h);
    let n;
    if (plane === 'sag') { q.rotation.y = -Math.PI / 2; q.position.set(pos, c(1, V.ny), c(2, V.nz)); n = new THREE.Vector3(1, 0, 0); }
    else if (plane === 'cor') { q.position.set(c(0, V.nx), c(1, V.ny), pos); n = new THREE.Vector3(0, 0, -1); }
    else { q.rotation.x = -Math.PI / 2; q.position.set(c(0, V.nx), pos, c(2, V.nz)); n = new THREE.Vector3(0, -1, 0); }
    if (this.flip) n.negate();
    // keep the half behind the slice (from the default viewpoint); slice itself sits just inside
    const p0 = q.position.clone().addScaledVector(n, -0.012);
    this.planeObj = new THREE.Plane().setFromNormalAndCoplanarPoint(n, p0);
    E.setClipPlane(this.planeObj);
    E.invalidate();
    this.stats = null;
    if (this.onUpdate) this.onUpdate();
  }

  synth(plane, s, seq, w, h, lab, ss = 2) {
    const W2 = w * ss, H2 = h * ss, n = W2 * H2, table = SIGNAL[seq], isCT = seq === 'ct';
    const sigC = CLASSES.map(c => isCT ? (table[c] + 1000) / 3500 : table[c]), texC = CLASSES.map(c => TEXTURE[c] || 0);
    const vs = new Float32Array(w * h), vt = new Float32Array(w * h);
    for (let p = 0; p < w * h; p++) { const raw = lab[p]; let ci = this.clsOf[raw & 0x7fff]; if (ci === CI.marrow && (raw & 0x8000)) ci = CI.cortical; vs[p] = sigC[ci]; vt[p] = texC[ci]; }
    const img = new Float32Array(n);
    for (let V = 0; V < H2; V++) {
      const v = (V + .5) / ss - .5, v0 = Math.max(0, Math.min(h - 2, Math.floor(v))), fv = Math.max(0, Math.min(1, v - v0));
      for (let U = 0; U < W2; U++) {
        const u = (U + .5) / ss - .5, u0 = Math.max(0, Math.min(w - 2, Math.floor(u))), fu = Math.max(0, Math.min(1, u - u0)), p = v0 * w + u0;
        const a = vs[p] + (vs[p + 1] - vs[p]) * fu, b = vs[p + w] + (vs[p + w + 1] - vs[p + w]) * fu;
        let val = a + (b - a) * fv;
        const t = vt[Math.min(h - 1, Math.max(0, Math.round(v))) * w + Math.min(w - 1, Math.max(0, Math.round(u)))];
        if (t) { const [x, y, z] = this.vox(plane, s, u, v); val *= 1 + t * (vnoise(x * .45, y * .45, z * .45) * 1.3 + vnoise(x * 1.35 + 17, y * 1.35, z * 1.35) * .7 - 1); }
        img[V * W2 + U] = val;
      }
    }
    const tmp = new Float32Array(n), k = [.2, .6, .2];
    for (let V = 0; V < H2; V++) for (let U = 0; U < W2; U++) { const q = V * W2 + U; tmp[q] = img[q] * k[1] + img[V * W2 + Math.max(0, U - 1)] * k[0] + img[V * W2 + Math.min(W2 - 1, U + 1)] * k[2]; }
    for (let V = 0; V < H2; V++) for (let U = 0; U < W2; U++) { const q = V * W2 + U; img[q] = tmp[q] * k[1] + tmp[Math.max(0, V - 1) * W2 + U] * k[0] + tmp[Math.min(H2 - 1, V + 1) * W2 + U] * k[2]; }
    const sigma = isCT ? .0022 : .02;
    let seed = (s * 7919 + (plane === 'sag' ? 1 : plane === 'cor' ? 2 : 3) * 104729) >>> 0;
    const rnd = () => { seed ^= seed << 13; seed >>>= 0; seed ^= seed >> 17; seed ^= seed << 5; seed >>>= 0; return seed / 4294967296; };
    for (let V = 0; V < H2; V++) for (let U = 0; U < W2; U++) {
      const q = V * W2 + U; let val = img[q];
      if (!isCT) { val *= 1 + .08 * Math.cos(U / W2 * 2.6 - .8) * Math.cos(V / H2 * 2.2 - .4); const n1 = gauss(rnd) * sigma, n2 = gauss(rnd) * sigma; val = Math.sqrt((val + n1) ** 2 + n2 * n2); }
      else val += gauss(rnd) * sigma;
      img[q] = val;
    }
    return { img, W2, H2 };
  }

  nameOf(L) {
    if (L === 0) return { name: 'Air', sub: 'Outside the body' };
    if (this.special[L]) return this.special[L];
    const s = this.engine.meta[L - 1];
    return { name: s.name, sub: (s.side ? (s.side === 'L' ? 'Left · ' : 'Right · ') : '') + LAYER[s.layer].name, s };
  }
  resolve(ndc, camera) {
    if (!this.cur) return null;
    const rc = new THREE.Raycaster(); rc.setFromCamera(ndc, camera);
    const hit = rc.intersectObject(this.quad, false)[0];
    if (!hit || !hit.uv) return null;
    const { w, h, lab } = this.cur;
    const u = Math.min(w - 1, Math.max(0, Math.floor(hit.uv.x * w))), v = Math.min(h - 1, Math.max(0, Math.floor((1 - hit.uv.y) * h)));
    const L = lab[v * w + u] & 0x7fff, nm = this.nameOf(L);
    return { name: nm.name, sub: nm.sub, redirect: L > 0 && L <= this.NS ? L - 1 : null, special: !nm.s ? nm : null };
  }
  sliceStats() {
    if (this.stats) return this.stats;
    const { lab, w, h } = this.cur, n = this.NS + 10;
    const cnt = new Uint32Array(n), sx = new Float64Array(n), sy = new Float64Array(n);
    for (let v = 0; v < h; v++) for (let u = 0; u < w; u++) { const L = lab[v * w + u] & 0x7fff; if (!L) continue; cnt[L]++; sx[L] += u; sy[L] += v; }
    this.stats = { cnt, sx, sy };
    return this.stats;
  }
  structuresInSlice() {
    const st = this.sliceStats(), rows = [];
    for (let L = 1; L < st.cnt.length; L++) if (st.cnt[L] >= 4 && (L <= this.NS || this.special[L])) rows.push({ L, area: st.cnt[L] / 100, ...this.nameOf(L), color: L <= this.NS ? LAYER[this.engine.meta[L - 1].layer].color : this.special[L].color });
    return rows.sort((a, b) => b.area - a.area);
  }
  labelCandidates() {
    if (!this.cur) return [];
    const { lab, w, h, s } = this.cur, st = this.sliceStats();
    // chamfer distance to the nearest boundary so anchors sit inside each structure
    const dt = new Float32Array(w * h).fill(1e6);
    for (let v = 0; v < h; v++) for (let u = 0; u < w; u++) {
      const p = v * w + u, L = lab[p] & 0x7fff;
      if (u === 0 || v === 0 || u === w - 1 || v === h - 1 || (lab[p - 1] & 0x7fff) !== L || (lab[p + 1] & 0x7fff) !== L || (lab[p - w] & 0x7fff) !== L || (lab[p + w] & 0x7fff) !== L) dt[p] = 0;
    }
    for (let v = 1; v < h; v++) for (let u = 1; u < w - 1; u++) { const p = v * w + u; dt[p] = Math.min(dt[p], dt[p - 1] + 1, dt[p - w] + 1, dt[p - w - 1] + 1.41, dt[p - w + 1] + 1.41); }
    for (let v = h - 2; v >= 0; v--) for (let u = w - 2; u > 0; u--) { const p = v * w + u; dt[p] = Math.min(dt[p], dt[p + 1] + 1, dt[p + w] + 1, dt[p + w + 1] + 1.41, dt[p + w - 1] + 1.41); }
    const boost = { arteries: 2.2, veins: 1.6, nerves: 2.4, brain: 1.1, muscles: 1.2, bones: 1.1, glands: 1.6, eye: 1.4, viscera: 1.3, teeth: 1.4, cartilage: 1.4, spinalcord: 1.4, lymph: 1.2, skin: .25, fascia: .4, joints: .9, meninges: .6, ear: 1.6 };
    const cand = new Map();
    for (let L = 1; L <= this.NS; L++) {
      const c = st.cnt[L]; if (c < 6) continue;
      const m = this.engine.meta[L - 1];
      if (this.scope && this.scope !== 'all' && m.layer !== this.scope) continue;
      cand.set(L, { L, c, cx: st.sx[L] / c, cy: st.sy[L] / c, best: -1e9, bu: 0, bv: 0, weight: Math.pow(c, .55) * (boost[m.layer] || 1) * 40 });
    }
    for (let v = 0; v < h; v++) for (let u = 0; u < w; u++) {
      const p = v * w + u, c = cand.get(lab[p] & 0x7fff); if (!c) continue;
      const sc = Math.min(dt[p], 6) - .03 * Math.hypot(u - c.cx, v - c.cy);
      if (sc > c.best) { c.best = sc; c.bu = u; c.bv = v; }
    }
    return [...cand.values()].sort((a, b) => b.weight - a.weight).slice(0, 80).map(c => ({
      id: c.L - 1, text: this.engine.meta[c.L - 1].name, world: this.world(this.plane, s, c.bu, c.bv), weight: c.weight, pickId: this.item.id,
    }));
  }
  // camera looking straight at the slice
  faceView() {
    const V = this.vol, q = this.quad.position.clone();
    const dir = this.plane === 'sag' ? new THREE.Vector3(-1, 0, 0) : this.plane === 'cor' ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(0, 1, .0001);
    if (this.flip) dir.negate();
    const { w, h } = this.dims(); const r = Math.max(w, h) * V.h * .62;
    const dist = r / Math.tan(THREE.MathUtils.degToRad(this.engine.camera.fov / 2));
    this.engine.flyTo(q, q.clone().add(dir.multiplyScalar(dist)));
  }
  obliqueView() {
    const q = this.quad.position.clone();
    const dir = this.plane === 'sag' ? new THREE.Vector3(-.85, .25, .45) : this.plane === 'cor' ? new THREE.Vector3(-.45, .3, .85) : new THREE.Vector3(-.4, .85, .4);
    if (this.flip) dir.x *= -1, this.plane === 'sag' && (dir.x = .85), this.plane === 'cor' && (dir.z *= -1), this.plane === 'ax' && (dir.y *= -1);
    this.engine.flyTo(q, q.clone().add(dir.normalize().multiplyScalar(95)));
  }
}

function tissueClass(s) {
  const c = s.cats[0], n = s.name;
  if (s.layer === 'skin') return 'skin';
  if (s.layer === 'hair') return 'hair';
  if (/Parotid gland/.test(n)) return 'parotid';
  if (/Thyroid gland/.test(n)) return 'thyroid';
  if (/Vitreous|Anterior chamber|Posterior segment|Anterior segment/.test(n)) return 'vitreous';
  if (/^Lens/.test(n)) return 'lens';
  if (/Cochlea|Vestibule|semicircular/i.test(n)) return 'labyrinth';
  switch (c) {
    case 'bone': case 'suture': return 'marrow';
    case 'enamel': case 'root': case 'dentin': return 'tooth';
    case 'cartilage': return 'cartilage';
    case 'muscle': return 'muscle';
    case 'tendon': case 'ligament': case 'fascia': case 'dura': case 'sclera': return 'tendon';
    case 'artery': return 'artery';
    case 'vein': return 'vein';
    case 'nerve': case 'ganglion': return 'nerve';
    case 'cortex': case 'nucleus': case 'cerebellum': case 'iris': case 'retina': case 'graymatter': return 'gm';
    case 'whitematter': case 'brainstem': return 'wm';
    case 'csf': return 'csf';
    case 'choroid': return 'choroid';
    case 'gland': return 'gland';
    case 'lymph': return 'lymph';
    case 'mucosa': case 'gingiva': return 'mucosa';
    case 'tongue': return 'tongue';
    case 'disc': return 'disc';
    case 'clear': return 'vitreous';
    case 'sinus': return 'air';
  }
  return 'muscle';
}
function hexRgb(h) { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
function gauss(rnd) { const u = rnd() || 1e-9, v = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(6.283185 * v); }
function hash3(x, y, z) { let h = (x * 374761393 + y * 668265263 + z * 2147483647) | 0; h = (h ^ (h >>> 13)) * 1274126177 | 0; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
function vnoise(x, y, z) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), xf = x - xi, yf = y - yi, zf = z - zi;
  const s = (t) => t * t * (3 - 2 * t), u = s(xf), v = s(yf), w = s(zf), l = (a, b, t) => a + (b - a) * t;
  return l(l(l(hash3(xi, yi, zi), hash3(xi + 1, yi, zi), u), l(hash3(xi, yi + 1, zi), hash3(xi + 1, yi + 1, zi), u), v),
    l(l(hash3(xi, yi, zi + 1), hash3(xi + 1, yi, zi + 1), u), l(hash3(xi, yi + 1, zi + 1), hash3(xi + 1, yi + 1, zi + 1), u), v), w);
}
