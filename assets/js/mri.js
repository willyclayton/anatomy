// MRI-style section viewer. Every voxel of a 1 mm label map knows which structure it belongs to;
// tissue classes are converted to synthetic T1 / T2 / FLAIR / CT signal with texture, partial
// volume blur, bias field and Rician noise, then labeled like a radiology atlas.
import { LAYERS, LAYER, loadMeta, loadVolume, descriptionHTML } from './data.js';
import { layoutLabels, renderLabels } from './labels.js';

const CLASSES = ['air', 'fat', 'marrow', 'cortical', 'tooth', 'muscle', 'tendon', 'artery', 'vein', 'nerve', 'gm', 'wm', 'csf', 'choroid',
  'skin', 'parotid', 'gland', 'thyroid', 'lymph', 'mucosa', 'tongue', 'cartilage', 'disc', 'vitreous', 'lens', 'labyrinth', 'hair'];
const CI = Object.fromEntries(CLASSES.map((c, i) => [c, i]));
// relative signal (0..1). CT in Hounsfield units.
const SIGNAL = {
  t1:    { air: 0, fat: .92, marrow: .58, cortical: .03, tooth: .02, muscle: .3, tendon: .06, artery: .04, vein: .14, nerve: .42, gm: .41, wm: .62, csf: .08, choroid: .45, skin: .52, parotid: .66, gland: .46, thyroid: .56, lymph: .38, mucosa: .4, tongue: .38, cartilage: .27, disc: .26, vitreous: .07, lens: .36, labyrinth: .09, hair: 0 },
  t2:    { air: 0, fat: .74, marrow: .52, cortical: .03, tooth: .02, muscle: .17, tendon: .05, artery: .03, vein: .1, nerve: .34, gm: .56, wm: .37, csf: 1, choroid: .72, skin: .38, parotid: .62, gland: .6, thyroid: .5, lymph: .62, mucosa: .76, tongue: .36, cartilage: .34, disc: .86, vitreous: .97, lens: .14, labyrinth: .96, hair: 0 },
  flair: { air: 0, fat: .6, marrow: .45, cortical: .03, tooth: .02, muscle: .2, tendon: .05, artery: .03, vein: .09, nerve: .4, gm: .62, wm: .43, csf: .05, choroid: .35, skin: .4, parotid: .55, gland: .55, thyroid: .5, lymph: .55, mucosa: .58, tongue: .4, cartilage: .33, disc: .45, vitreous: .07, lens: .2, labyrinth: .09, hair: 0 },
  ct:    { air: -1000, fat: -95, marrow: 320, cortical: 1500, tooth: 2400, muscle: 52, tendon: 85, artery: 42, vein: 40, nerve: 35, gm: 38, wm: 28, csf: 6, choroid: 40, skin: 45, parotid: -15, gland: 55, thyroid: 115, lymph: 40, mucosa: 45, tongue: 50, cartilage: 120, disc: 90, vitreous: 9, lens: 110, labyrinth: 12, hair: -1000 },
};
const TEXTURE = { fat: .05, marrow: .14, muscle: .07, gm: .03, wm: .025, gland: .1, parotid: .12, tongue: .09, lymph: .05, mucosa: .06, skin: .05, thyroid: .05, nerve: .05 };
const SEQ = {
  t1: { name: 'T1-weighted spin echo', note: 'Fat bright, CSF dark, white matter brighter than grey. Fast-flowing arteries appear as black flow voids.', level: .5, width: 1 },
  t2: { name: 'T2-weighted fast spin echo', note: 'Water bright: CSF, vitreous, inner-ear fluid and the nucleus pulposus light up. Grey matter is brighter than white.', level: .5, width: 1 },
  flair: { name: 'T2 FLAIR', note: 'T2 contrast with free water (CSF) nulled, so the grey/white boundary and parenchyma stand out.', level: .45, width: .95 },
  ct: { name: 'CT (soft-tissue window)', note: 'Hounsfield units. Narrow the width or raise the level for a bone window.', level: (50 + 1000) / 3500, width: 420 / 3500 },
  atlas: { name: 'Segmentation atlas', note: 'Every voxel colored by its anatomical system.', level: .5, width: 1 },
};
const PLANES = {
  sag: { name: 'Sagittal', axis: 0 },  // fixed x; rows y (S at top), cols z (anterior on the left)
  cor: { name: 'Coronal', axis: 2 },   // fixed z; rows y, cols x (patient right on the viewer's left)
  ax: { name: 'Axial', axis: 1 },      // fixed y; rows z (anterior at top), cols x (patient right on the left)
};

export class MRIViewer {
  constructor(root) {
    this.root = root;
    this.plane = 'sag'; this.seq = 't1';
    this.level = .5; this.width = 1;
    this.labelsOn = true; this.outline = false; this.scope = 'all'; this.density = 28;
    this.pinned = -1;
  }

  async init() {
    const loadEl = this.root.querySelector('#loadmri');
    const bar = loadEl.querySelector('.bar i');
    try {
      const [{ list, desc }, vol] = await Promise.all([loadMeta(), loadVolume(p => bar.style.width = (p * 100).toFixed(0) + '%')]);
      this.meta = list; this.desc = desc; this.vol = vol;
    } catch (e) {
      loadEl.classList.add('err'); loadEl.querySelector('p').textContent = 'The volume could not load: ' + e.message + '. Reload the page to try again.';
      throw e;
    }
    loadEl.hidden = true;
    const V = this.vol, NS = this.meta.length;
    this.NS = NS;
    this.special = {
      [V.special.fat]: { name: 'Fat', sub: 'Subcutaneous, intermuscular and orbital fat', cls: 'fat', color: '#e9d58f' },
      [V.special.csf]: { name: 'Cerebrospinal fluid', sub: 'Subarachnoid space and cisterns', cls: 'csf', color: '#6aa6d8' },
      [V.special.air]: { name: 'Air', sub: 'Nasal cavity, pharynx, oral cavity and larynx', cls: 'air', color: '#0b0b0b' },
      [V.special.sinus]: { name: 'Maxillary sinus', sub: 'Air-filled paranasal sinus', cls: 'air', color: '#1a2b2b' },
      [V.special.skin]: { name: 'Skin', sub: '', cls: 'skin', color: '#d9a184' },
    };
    // label -> tissue class + display color lookup tables
    const maxL = NS + 10;
    this.clsOf = new Uint8Array(maxL);
    this.colOf = new Uint8Array(maxL * 3);
    for (const s of this.meta) {
      const L = s.id + 1;
      this.clsOf[L] = CI[this.tissueClass(s)];
      const c = hexRgb(LAYER[s.layer].color);
      const j = ((s.id * 2654435761) >>> 0) / 4294967296;
      for (let k = 0; k < 3; k++) this.colOf[L * 3 + k] = Math.max(0, Math.min(255, c[k] * (0.82 + j * 0.3)));
    }
    for (const [L, sp] of Object.entries(this.special)) { this.clsOf[L] = CI[sp.cls]; const c = hexRgb(sp.color); this.colOf.set(c, L * 3); }
    this.clsOf[0] = CI.air;
    this.center = [Math.round(V.nx / 2) - 18, Math.round(V.ny * 0.62), Math.round(V.nz * 0.55)];
    this.buildUI();
    this.canvas = this.root.querySelector('#cmri');
    this.ctx = this.canvas.getContext('2d');
    this.stage = this.root.querySelector('#stagemri');
    this.bindPointer();
    new ResizeObserver(() => this.draw()).observe(this.stage);
    this.setSeq('t1');
    this.setPlane('sag');
  }

  tissueClass(s) {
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
      case 'cortex': case 'nucleus': case 'cerebellum': case 'iris': case 'retina': return 'gm';
      case 'graymatter': return 'gm';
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

  // ---------- geometry of planes ----------
  dims(plane = this.plane) {
    const V = this.vol;
    if (plane === 'sag') return { w: V.nz, h: V.ny, n: V.nx };
    if (plane === 'cor') return { w: V.nx, h: V.ny, n: V.nz };
    return { w: V.nx, h: V.nz, n: V.ny };
  }
  // voxel index of image pixel (u,v) on slice s
  vox(plane, s, u, v) {
    const V = this.vol;
    let x, y, z;
    if (plane === 'sag') { x = s; y = V.ny - 1 - v; z = V.nz - 1 - u; }
    else if (plane === 'cor') { z = s; y = V.ny - 1 - v; x = u; }
    else { y = s; z = V.nz - 1 - v; x = u; }
    return [x, y, z];
  }
  pix(plane, x, y, z) {
    const V = this.vol;
    if (plane === 'sag') return [V.nz - 1 - z, V.ny - 1 - y];
    if (plane === 'cor') return [x, V.ny - 1 - y];
    return [x, V.nz - 1 - z];
  }
  sliceIndex(plane = this.plane) { return plane === 'sag' ? this.center[0] : plane === 'cor' ? this.center[2] : this.center[1]; }
  setSliceIndex(i, plane = this.plane) {
    const n = this.dims(plane).n; i = Math.max(0, Math.min(n - 1, Math.round(i)));
    if (plane === 'sag') this.center[0] = i; else if (plane === 'cor') this.center[2] = i; else this.center[1] = i;
  }

  extract(plane, s) {
    const V = this.vol, { w, h } = this.dims(plane);
    const lab = new Uint16Array(w * h);
    const D = V.data, nx = V.nx, nz = V.nz;
    for (let v = 0; v < h; v++) for (let u = 0; u < w; u++) {
      const [x, y, z] = this.vox(plane, s, u, v);
      lab[v * w + u] = D[x + nx * (z + nz * y)];
    }
    return { lab, w, h };
  }

  // synthetic image at 2x the voxel grid: bilinear interpolation of tissue signal gives
  // partial-volume edges, then texture, light blur, coil bias field and Rician noise.
  synth(plane, s, seq, w, h, lab, ss = 2) {
    const W2 = w * ss, H2 = h * ss, n = W2 * H2;
    const table = SIGNAL[seq === 'atlas' ? 't1' : seq];
    const isCT = seq === 'ct';
    const sigC = CLASSES.map(c => isCT ? (table[c] + 1000) / 3500 : table[c]);
    const texC = CLASSES.map(c => TEXTURE[c] || 0);
    const cortI = CI.cortical, marI = CI.marrow;
    // per-voxel signal and texture amplitude
    const vs = new Float32Array(w * h), vt = new Float32Array(w * h);
    for (let p = 0; p < w * h; p++) {
      const raw = lab[p]; let ci = this.clsOf[raw & 0x7fff];
      if (ci === marI && (raw & 0x8000)) ci = cortI;
      vs[p] = sigC[ci]; vt[p] = texC[ci];
    }
    const img = new Float32Array(n);
    const fixed = this.vox(plane, s, 0, 0);
    for (let V = 0; V < H2; V++) {
      const v = (V + 0.5) / ss - 0.5, v0 = Math.max(0, Math.min(h - 2, Math.floor(v))), fv = Math.max(0, Math.min(1, v - v0));
      for (let U = 0; U < W2; U++) {
        const u = (U + 0.5) / ss - 0.5, u0 = Math.max(0, Math.min(w - 2, Math.floor(u))), fu = Math.max(0, Math.min(1, u - u0));
        const p = v0 * w + u0;
        const a = vs[p] + (vs[p + 1] - vs[p]) * fu, b = vs[p + w] + (vs[p + w + 1] - vs[p + w]) * fu;
        let val = a + (b - a) * fv;
        const t = vt[Math.round(v) * w + Math.round(u)] || 0;
        if (t) {
          // texture in patient space so it stays coherent from slice to slice
          let x, y, z;
          if (plane === 'sag') { x = fixed[0]; y = this.vol.ny - 1 - v; z = this.vol.nz - 1 - u; }
          else if (plane === 'cor') { z = fixed[2]; y = this.vol.ny - 1 - v; x = u; }
          else { y = fixed[1]; z = this.vol.nz - 1 - v; x = u; }
          val *= 1 + t * (vnoise(x * .45, y * .45, z * .45) * 1.3 + vnoise(x * 1.35 + 17, y * 1.35, z * 1.35) * .7 - 1);
        }
        img[V * W2 + U] = val;
      }
    }
    // light gaussian (sigma ~0.8 px at 2x) for the point-spread of a real acquisition
    const k3 = [0.2, 0.6, 0.2];
    const tmp = new Float32Array(n);
    for (let V = 0; V < H2; V++) for (let U = 0; U < W2; U++) {
      const q = V * W2 + U;
      tmp[q] = img[q] * k3[1] + img[V * W2 + Math.max(0, U - 1)] * k3[0] + img[V * W2 + Math.min(W2 - 1, U + 1)] * k3[2];
    }
    for (let V = 0; V < H2; V++) for (let U = 0; U < W2; U++) {
      const q = V * W2 + U;
      img[q] = tmp[q] * k3[1] + tmp[Math.max(0, V - 1) * W2 + U] * k3[0] + tmp[Math.min(H2 - 1, V + 1) * W2 + U] * k3[2];
    }
    const sigma = isCT ? 0.0022 : 0.02;
    let seed = (s * 7919 + (plane === 'sag' ? 1 : plane === 'cor' ? 2 : 3) * 104729) >>> 0;
    const rnd = () => { seed ^= seed << 13; seed >>>= 0; seed ^= seed >> 17; seed ^= seed << 5; seed >>>= 0; return seed / 4294967296; };
    for (let V = 0; V < H2; V++) for (let U = 0; U < W2; U++) {
      const q = V * W2 + U;
      let val = img[q];
      if (!isCT) {
        val *= 1 + 0.08 * Math.cos(U / W2 * 2.6 - 0.8) * Math.cos(V / H2 * 2.2 - 0.4);
        const n1 = gauss(rnd) * sigma, n2 = gauss(rnd) * sigma;
        val = Math.sqrt((val + n1) ** 2 + n2 * n2);
      } else val += gauss(rnd) * sigma;
      img[q] = val;
    }
    return { img, W2, H2 };
  }

  // ---------- drawing ----------
  draw() {
    if (!this.vol || !this.active) return;
    const stage = this.stage.getBoundingClientRect();
    const W = Math.max(1, Math.floor(stage.width)), H = Math.max(1, Math.floor(stage.height));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (this.canvas.width !== Math.floor(W * dpr) || this.canvas.height !== Math.floor(H * dpr)) { this.canvas.width = Math.floor(W * dpr); this.canvas.height = Math.floor(H * dpr); }
    this.W = W; this.H = H;
    const plane = this.plane, s = this.sliceIndex();
    const { lab, w, h } = this.extract(plane, s);
    this.cur = { lab, w, h, plane, s };
    // fit
    const pad = W < 600 ? 8 : 24;
    const scale = Math.min((W - pad * 2) / w, (H - pad * 2 - 24) / h);
    const ox = (W - w * scale) / 2, oy = (H - h * scale) / 2 - 6;
    this.xf = { scale, ox, oy };
    // image
    const SS = 2;
    const off = this.off || (this.off = document.createElement('canvas'));
    off.width = w * SS; off.height = h * SS;
    const octx = off.getContext('2d');
    const id = octx.createImageData(w * SS, h * SS);
    const { img, W2, H2 } = this.synth(plane, s, this.seq === 'atlas' ? 't1' : this.seq, w, h, lab, SS);
    const lo = this.level - this.width / 2, inv = 1 / Math.max(1e-4, this.width);
    for (let V = 0; V < H2; V++) for (let U = 0; U < W2; U++) {
      const q = V * W2 + U, d = q * 4;
      if (this.seq === 'atlas') {
        const L = lab[((V / SS) | 0) * w + ((U / SS) | 0)] & 0x7fff, g = Math.max(0, Math.min(1, img[q])) * 0.55 + 0.45;
        id.data[d] = this.colOf[L * 3] * g; id.data[d + 1] = this.colOf[L * 3 + 1] * g; id.data[d + 2] = this.colOf[L * 3 + 2] * g; id.data[d + 3] = L === 0 ? 0 : 255;
      } else {
        const g = Math.max(0, Math.min(1, (img[q] - lo) * inv)) * 255;
        id.data[d] = g; id.data[d + 1] = g; id.data[d + 2] = g; id.data[d + 3] = 255;
      }
    }
    // pinned structure tint + outlines (on the 2x grid)
    if (this.pinned >= 0 || this.outline) {
      const P = this.pinned + 1;
      const at = (U, V) => lab[((V / SS) | 0) * w + ((U / SS) | 0)] & 0x7fff;
      for (let V = 0; V < H2; V++) for (let U = 0; U < W2; U++) {
        const L = at(U, V);
        const edge = (U < W2 - 1 && at(U + 1, V) !== L) || (V < H2 - 1 && at(U, V + 1) !== L) || (U > 0 && at(U - 1, V) !== L) || (V > 0 && at(U, V - 1) !== L);
        const d = (V * W2 + U) * 4;
        if (L === P && P > 0) {
          const a = edge ? 0.95 : 0.25;
          id.data[d] = id.data[d] * (1 - a) + 255 * a; id.data[d + 1] = id.data[d + 1] * (1 - a) + 176 * a; id.data[d + 2] = id.data[d + 2] * (1 - a) + 60 * a;
        } else if (this.outline && edge && L > 0 && L <= this.NS && U < W2 - 1 && at(U + 1, V) !== L) {
          const a = 0.6;
          id.data[d] = id.data[d] * (1 - a) + this.colOf[L * 3] * a; id.data[d + 1] = id.data[d + 1] * (1 - a) + this.colOf[L * 3 + 1] * a; id.data[d + 2] = id.data[d + 2] * (1 - a) + this.colOf[L * 3 + 2] * a;
        }
      }
    }
    octx.putImageData(id, 0, 0);
    const ctx = this.ctx;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(off, ox, oy, w * scale, h * scale);
    // orientation letters
    ctx.font = '600 13px "IBM Plex Mono", monospace'; ctx.fillStyle = 'rgba(235,240,244,.75)'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const ori = plane === 'sag' ? ['S', 'I', 'A', 'P'] : plane === 'cor' ? ['S', 'I', 'R', 'L'] : ['A', 'P', 'R', 'L'];
    ctx.fillText(ori[0], ox + w * scale / 2, Math.max(10, oy - 10));
    ctx.fillText(ori[1], ox + w * scale / 2, Math.min(H - 10, oy + h * scale + 10));
    ctx.fillText(ori[2], Math.max(10, ox - 12), oy + h * scale / 2);
    ctx.fillText(ori[3], Math.min(W - 10, ox + w * scale + 12), oy + h * scale / 2);
    // scale bar (5 cm)
    const sb = 50 * scale; ctx.strokeStyle = 'rgba(235,240,244,.7)'; ctx.lineWidth = 1;
    const bx = ox + w * scale - sb, by = oy + h * scale - 8;
    ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(bx + sb, by); ctx.moveTo(bx, by - 4); ctx.lineTo(bx, by + 2); ctx.moveTo(bx + sb, by - 4); ctx.lineTo(bx + sb, by + 2); ctx.stroke();
    ctx.textAlign = 'right'; ctx.font = '500 11px "IBM Plex Mono", monospace'; ctx.fillText('5 cm', bx + sb, by - 9);
    this.updateOverlays();
    this.updateLabels();
    this.drawLocalizers();
  }

  sliceStats() {
    const { lab, w, h } = this.cur;
    const n = this.NS + 10;
    const cnt = new Uint32Array(n), sx = new Float64Array(n), sy = new Float64Array(n);
    for (let v = 0; v < h; v++) for (let u = 0; u < w; u++) {
      const L = lab[v * w + u] & 0x7fff; if (!L) continue;
      cnt[L]++; sx[L] += u; sy[L] += v;
    }
    return { cnt, sx, sy };
  }

  updateLabels() {
    const svg = this.root.querySelector('#labelsmri');
    const { lab, w, h } = this.cur;
    const st = this.sliceStats();
    this.stats = st;
    this.renderSliceList(st);
    if (!this.labelsOn) { svg.textContent = ''; return; }
    // distance-to-boundary (chamfer) so anchors sit well inside each structure
    const dt = new Float32Array(w * h);
    for (let p = 0; p < w * h; p++) dt[p] = 1e6;
    for (let v = 0; v < h; v++) for (let u = 0; u < w; u++) {
      const p = v * w + u, L = lab[p] & 0x7fff;
      if ((u > 0 && (lab[p - 1] & 0x7fff) !== L) || (v > 0 && (lab[p - w] & 0x7fff) !== L) || u === 0 || v === 0 || u === w - 1 || v === h - 1 ||
        (lab[p + 1] & 0x7fff) !== L || (lab[p + w] & 0x7fff) !== L) dt[p] = 0;
    }
    for (let v = 1; v < h; v++) for (let u = 1; u < w - 1; u++) { const p = v * w + u; dt[p] = Math.min(dt[p], dt[p - 1] + 1, dt[p - w] + 1, dt[p - w - 1] + 1.41, dt[p - w + 1] + 1.41); }
    for (let v = h - 2; v >= 0; v--) for (let u = w - 2; u > 0; u--) { const p = v * w + u; dt[p] = Math.min(dt[p], dt[p + 1] + 1, dt[p + w] + 1, dt[p + w + 1] + 1.41, dt[p + w - 1] + 1.41); }
    const boost = { arteries: 2.2, veins: 1.6, nerves: 2.4, brain: 1.1, muscles: 1.2, bones: 1.1, glands: 1.6, eye: 1.4, viscera: 1.3, teeth: 1.4, cartilage: 1.4, spinalcord: 1.4, lymph: 1.2, skin: .25, fascia: .4, joints: .9, meninges: .6, ear: 1.6 };
    const cand = new Map();
    for (let L = 1; L <= this.NS; L++) {
      const c = st.cnt[L]; if (c < 6) continue;
      const s = this.meta[L - 1];
      if (this.scope !== 'all' && s.layer !== this.scope) continue;
      cand.set(L, { L, c, cx: st.sx[L] / c, cy: st.sy[L] / c, best: -1e9, bu: 0, bv: 0, weight: Math.pow(c, .55) * (boost[s.layer] || 1) });
    }
    if (this.scope === 'all') for (const L of Object.keys(this.special)) {
      const l = +L, c = st.cnt[l]; if (c < 40 || this.special[l].cls === 'fat') continue;
      cand.set(l, { L: l, c, cx: st.sx[l] / c, cy: st.sy[l] / c, best: -1e9, bu: 0, bv: 0, weight: Math.pow(c, .5) * .6 });
    }
    for (let v = 0; v < h; v++) for (let u = 0; u < w; u++) {
      const p = v * w + u, L = lab[p] & 0x7fff;
      const c = cand.get(L); if (!c) continue;
      const score = Math.min(dt[p], 6) - 0.03 * Math.hypot(u - c.cx, v - c.cy);
      if (score > c.best) { c.best = score; c.bu = u; c.bv = v; }
    }
    // dedupe paired names: keep the larger
    const byName = new Map();
    for (const c of cand.values()) {
      const name = this.nameOf(c.L).name;
      const prev = byName.get(name);
      if (!prev || prev.c < c.c) byName.set(name, c);
    }
    const { scale, ox, oy } = this.xf;
    const items = [...byName.values()].sort((a, b) => b.weight - a.weight).map(c => ({
      id: c.L - 1, text: this.nameOf(c.L).name, ax: ox + (c.bu + .5) * scale, ay: oy + (c.bv + .5) * scale, weight: c.weight,
    }));
    const placed = layoutLabels(items, this.W, this.H, { max: this.density, gap: this.W < 600 ? 15 : 16, margin: 10, top: 18, bottom: 34, extent: [ox, ox + w * scale], mid: ox + w * scale / 2 });
    renderLabels(svg, placed, this.pinned, (id) => { if (id < this.NS) this.pin(id); });
  }

  nameOf(L) {
    if (L === 0) return { name: 'Air', sub: 'Outside the body' };
    if (this.special[L]) return this.special[L];
    const s = this.meta[L - 1];
    return { name: s.name, sub: (s.side ? (s.side === 'L' ? 'Left · ' : 'Right · ') : '') + LAYER[s.layer].name, s };
  }

  renderSliceList(st) {
    const ul = this.root.querySelector('#slice-list');
    const rows = [];
    for (let L = 1; L < st.cnt.length; L++) if (st.cnt[L] >= 4 && (L <= this.NS || this.special[L])) rows.push([L, st.cnt[L]]);
    rows.sort((a, b) => b[1] - a[1]);
    ul.innerHTML = rows.slice(0, 120).map(([L, c]) => {
      const nm = this.nameOf(L), col = L <= this.NS ? LAYER[this.meta[L - 1].layer].color : this.special[L].color;
      const side = L <= this.NS && this.meta[L - 1].side ? ` (${this.meta[L - 1].side})` : '';
      return `<li data-l="${L}" class="${L - 1 === this.pinned ? 'sel' : ''}"><i style="background:${col}"></i><span>${esc(nm.name + side)}</span><small>${(c / 100).toFixed(1)} cm²</small></li>`;
    }).join('');
  }

  updateOverlays() {
    const plane = this.plane, s = this.sliceIndex(), n = this.dims().n, V = this.vol;
    const ax = PLANES[plane].axis;
    const mm = ((V.origin[ax] + (s + .5) * V.h) * 10).toFixed(1);
    const coordName = ['x', 'y', 'z'][ax];
    this.root.querySelector('#mri-ovl-tl').textContent = `${PLANES[plane].name.toUpperCase()}  ${this.seq === 'atlas' ? 'ATLAS' : this.seq.toUpperCase()}\nSlice ${s + 1} / ${n}\n${coordName} = ${mm} mm`;
    this.root.querySelector('#mri-ovl-br').textContent = this.seq === 'ct'
      ? `W ${(this.width * 3500).toFixed(0)}  L ${(this.level * 3500 - 1000).toFixed(0)} HU\n1.0 mm isotropic`
      : `W ${(this.width * 100).toFixed(0)}  L ${(this.level * 100).toFixed(0)}\n1.0 mm isotropic`;
    this.root.querySelector('#mri-pos').textContent = `${PLANES[plane].name} · slice ${s + 1} of ${n} · ${coordName} = ${mm} mm`;
    const sl = this.root.querySelector('#mri-slice'); sl.max = n - 1; sl.value = s;
  }

  drawLocalizers() {
    const wrap = this.root.querySelector('#mri-locs');
    const others = ['sag', 'cor', 'ax'].filter(p => p !== this.plane);
    if (!this.locCanvases) {
      wrap.innerHTML = others.map(() => '<figure><canvas></canvas><figcaption></figcaption></figure>').join('');
      this.locCanvases = [...wrap.querySelectorAll('canvas')];
      this.locCanvases.forEach((cv, i) => cv.addEventListener('click', (e) => {
        const p = cv.dataset.plane; const r = cv.getBoundingClientRect();
        const { w, h } = this.dims(p);
        const sc = Math.min(r.width / w, r.height / h), ox = (r.width - w * sc) / 2, oy = (r.height - h * sc) / 2;
        const u = (e.clientX - r.left - ox) / sc, v = (e.clientY - r.top - oy) / sc;
        const [x, y, z] = this.vox(p, this.sliceIndex(p), Math.round(u), Math.round(v));
        if (this.plane === 'sag') this.center[0] = x; else if (this.plane === 'cor') this.center[2] = z; else this.center[1] = y;
        this.clampCenter(); this.draw();
      }));
    }
    others.forEach((p, i) => {
      const cv = this.locCanvases[i]; cv.dataset.plane = p;
      cv.parentElement.querySelector('figcaption').textContent = PLANES[p].name;
      const { lab, w, h } = this.extract(p, this.sliceIndex(p));
      const { img } = this.synth(p, this.sliceIndex(p), this.seq === 'atlas' || this.seq === 'ct' ? 't1' : this.seq, w, h, lab, 1);
      const S = 180; cv.width = S; cv.height = S;
      const c = cv.getContext('2d');
      const off = document.createElement('canvas'); off.width = w; off.height = h;
      const oc = off.getContext('2d'); const d = oc.createImageData(w, h);
      for (let q = 0; q < w * h; q++) { const g = Math.max(0, Math.min(1, img[q])) * 255; d.data[q * 4] = d.data[q * 4 + 1] = d.data[q * 4 + 2] = g; d.data[q * 4 + 3] = 255; }
      oc.putImageData(d, 0, 0);
      c.fillStyle = '#000'; c.fillRect(0, 0, S, S);
      const sc = Math.min(S / w, S / h), ox = (S - w * sc) / 2, oy = (S - h * sc) / 2;
      c.imageSmoothingEnabled = true; c.drawImage(off, ox, oy, w * sc, h * sc);
      // current plane line
      const [x, y, z] = this.center;
      const [pu, pv] = this.pix(p, x, y, z);
      c.strokeStyle = '#e3a84c'; c.lineWidth = 1.5; c.beginPath();
      const vertical = (this.plane === 'sag' && p !== 'sag') || (this.plane === 'cor' && p === 'sag');
      if (this.plane === 'ax') { c.moveTo(ox, oy + (pv + .5) * sc); c.lineTo(ox + w * sc, oy + (pv + .5) * sc); }
      else if (vertical) { c.moveTo(ox + (pu + .5) * sc, oy); c.lineTo(ox + (pu + .5) * sc, oy + h * sc); }
      else { c.moveTo(ox, oy + (pv + .5) * sc); c.lineTo(ox + w * sc, oy + (pv + .5) * sc); }
      c.stroke();
    });
  }
  clampCenter() { const V = this.vol; this.center = [Math.max(0, Math.min(V.nx - 1, this.center[0])), Math.max(0, Math.min(V.ny - 1, this.center[1])), Math.max(0, Math.min(V.nz - 1, this.center[2]))]; }

  // ---------- interaction ----------
  toPixel(clientX, clientY) {
    const r = this.canvas.getBoundingClientRect();
    const { scale, ox, oy } = this.xf;
    const u = Math.floor((clientX - r.left - ox) / scale), v = Math.floor((clientY - r.top - oy) / scale);
    const { w, h } = this.cur;
    if (u < 0 || v < 0 || u >= w || v >= h) return null;
    return { u, v, L: this.cur.lab[v * w + u] & 0x7fff, x: clientX - r.left, y: clientY - r.top };
  }
  bindPointer() {
    const cv = this.canvas, tip = this.root.querySelector('#tipmri');
    let drag = null;
    cv.addEventListener('contextmenu', e => e.preventDefault());
    cv.addEventListener('pointerdown', e => {
      drag = { x: e.clientX, y: e.clientY, b: e.button, level: this.level, width: this.width, moved: false };
      cv.setPointerCapture(e.pointerId);
    });
    cv.addEventListener('pointermove', e => {
      if (drag && (drag.b === 2 || e.shiftKey && drag.b === 0)) {
        const dx = (e.clientX - drag.x) / 400, dy = (e.clientY - drag.y) / 400;
        const span = this.seq === 'ct' ? 0.6 : 1;
        this.width = Math.max(0.02, drag.width + dx * span); this.level = Math.max(-0.2, Math.min(1.2, drag.level - dy * span));
        drag.moved = true; this.syncWindowUI(); this.draw(); return;
      }
      if (drag && drag.b === 0 && e.pointerType !== 'mouse') {
        const dy = e.clientY - drag.y;
        if (Math.abs(dy) > 12) { this.setSliceIndex(this.sliceIndex() + Math.sign(dy) * -1); drag.y = e.clientY; drag.moved = true; this.draw(); }
        return;
      }
      const p = this.toPixel(e.clientX, e.clientY);
      this.showInfo(p ? p.L : -1, true);
      if (p && p.L) {
        const nm = this.nameOf(p.L);
        tip.innerHTML = `${esc(nm.name)}<small>${esc(nm.sub || '')}</small>`;
        tip.style.left = p.x + 'px'; tip.style.top = p.y + 'px'; tip.hidden = false;
      } else tip.hidden = true;
    });
    cv.addEventListener('pointerup', e => {
      if (drag && !drag.moved && drag.b === 0) {
        const p = this.toPixel(e.clientX, e.clientY);
        if (p) {
          // crosshair for localizers
          const [x, y, z] = this.vox(this.plane, this.sliceIndex(), p.u, p.v);
          const keep = this.sliceIndex(); this.center = [x, y, z]; this.setSliceIndex(keep);
          this.pin(p.L > 0 && p.L <= this.NS ? p.L - 1 : -1);
        }
      }
      drag = null;
    });
    cv.addEventListener('pointerleave', () => { tip.hidden = true; this.showInfo(this.pinned >= 0 ? this.pinned + 1 : -1, false); });
    cv.addEventListener('wheel', e => { e.preventDefault(); this.setSliceIndex(this.sliceIndex() + (e.deltaY > 0 ? 1 : -1) * (e.shiftKey ? 5 : 1)); this.draw(); }, { passive: false });
    window.addEventListener('keydown', e => {
      if (!this.active || e.target.matches('input, select, textarea')) return;
      if (e.key === 'ArrowUp' || e.key === 'ArrowRight') { this.setSliceIndex(this.sliceIndex() + 1); this.draw(); e.preventDefault(); }
      if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') { this.setSliceIndex(this.sliceIndex() - 1); this.draw(); e.preventDefault(); }
    });
  }

  pin(id) {
    this.pinned = id;
    this.draw();
    this.showInfo(id >= 0 ? id + 1 : -1, false);
  }

  showInfo(L, hover) {
    const el = this.root.querySelector('#infomri');
    if (hover && this.pinned >= 0 && L === -1) return;
    if (L < 0 || L === 0) {
      if (this.pinned >= 0 && hover) return;
      el.innerHTML = `<p class="eyebrow">Under cursor</p><h2 class="info-name">—</h2><p class="muted">Hover the image to identify any pixel. Click to pin a structure; it stays outlined as you scroll through slices.</p>`;
      return;
    }
    if (hover && this.pinned >= 0 && L !== this.pinned + 1) {
      // keep pinned card, only tooltip updates
      return;
    }
    const nm = this.nameOf(L);
    const s = nm.s;
    const d = s ? this.desc[s.name.toLowerCase()] : null;
    el.innerHTML = `<p class="eyebrow">${this.pinned === L - 1 ? 'Pinned structure' : 'Under cursor'}</p>
      <h2 class="info-name">${esc(nm.name)}</h2>
      <p class="muted small">${esc(nm.sub || '')}</p>
      ${s ? `<div class="btns"><button class="btn primary" type="button" data-act="3d">Show in 3D</button>${this.pinned >= 0 ? '<button class="btn" type="button" data-act="unpin">Unpin</button>' : ''}<button class="btn" type="button" data-act="best">Best slice</button></div>` : ''}
      ${d ? `<div class="desc">${descriptionHTML(d.split('\n').slice(0, 6).join('\n'))}</div><p class="desc-src">Text adapted from Wikipedia via Z-Anatomy (CC BY-SA).</p>` : ''}`;
    el.querySelector('[data-act="3d"]')?.addEventListener('click', () => { location.hash = 'dissection'; setTimeout(() => window.__atlas && window.__atlas.select(s.id, true), 60); });
    el.querySelector('[data-act="unpin"]')?.addEventListener('click', () => this.pin(-1));
    el.querySelector('[data-act="best"]')?.addEventListener('click', () => this.showStructure(s.id));
  }

  // jump to the slice where a structure is largest in the current plane
  showStructure(id) {
    if (!this.vol) return;
    const L = id + 1, V = this.vol, D = V.data;
    const best = { sag: [0, -1], cor: [0, -1], ax: [0, -1] };
    const cx = new Uint32Array(V.nx), cy = new Uint32Array(V.ny), cz = new Uint32Array(V.nz);
    for (let y = 0; y < V.ny; y++) for (let z = 0; z < V.nz; z++) {
      const base = V.nx * (z + V.nz * y);
      for (let x = 0; x < V.nx; x++) if ((D[base + x] & 0x7fff) === L) { cx[x]++; cy[y]++; cz[z]++; }
    }
    const arg = (a) => { let m = 0, i = -1; for (let k = 0; k < a.length; k++) if (a[k] > m) { m = a[k]; i = k; } return [m, i]; };
    best.sag = arg(cx); best.cor = arg(cz); best.ax = arg(cy);
    if (best.sag[1] < 0) { this.pin(-1); return; }
    // choose the plane showing the largest cross-section
    const plane = ['sag', 'cor', 'ax'].sort((a, b) => best[b][0] - best[a][0])[0];
    this.center = [best.sag[1], best.ax[1], best.cor[1]];
    this.pinned = id;
    this.setPlane(plane);
    this.showInfo(L, false);
  }

  // ---------- UI ----------
  buildUI() {
    const R = this.root;
    R.querySelector('#mri-plane').addEventListener('click', e => { const b = e.target.closest('[data-plane]'); if (b) this.setPlane(b.dataset.plane); });
    R.querySelector('#mri-seq').addEventListener('click', e => { const b = e.target.closest('[data-seq]'); if (b) this.setSeq(b.dataset.seq); });
    R.querySelector('#mri-slice').addEventListener('input', e => { this.setSliceIndex(+e.target.value); this.draw(); });
    R.querySelector('#mri-level').addEventListener('input', e => { this.level = +e.target.value; this.draw(); });
    R.querySelector('#mri-width').addEventListener('input', e => { this.width = +e.target.value; this.draw(); });
    R.querySelector('#mri-labels').addEventListener('change', e => { this.labelsOn = e.target.checked; this.draw(); });
    R.querySelector('#mri-outline').addEventListener('change', e => { this.outline = e.target.checked; this.draw(); });
    R.querySelector('#mri-density').addEventListener('input', e => { this.density = +e.target.value; this.draw(); });
    const scope = R.querySelector('#mri-scope');
    scope.innerHTML = `<option value="all">Everything</option>` + LAYERS.filter(l => l.id !== 'hair').map(l => `<option value="${l.id}">${l.name}</option>`).join('');
    scope.addEventListener('change', () => { this.scope = scope.value; this.draw(); });
    R.querySelector('#slice-list').addEventListener('click', e => { const li = e.target.closest('[data-l]'); if (!li) return; const L = +li.dataset.l; if (L <= this.NS) this.pin(L - 1 === this.pinned ? -1 : L - 1); });
  }
  setPlane(p) {
    this.plane = p;
    this.root.querySelectorAll('#mri-plane button').forEach(b => b.classList.toggle('on', b.dataset.plane === p));
    this.locCanvases = null;
    this.draw();
  }
  setSeq(q) {
    this.seq = q;
    this.root.querySelectorAll('#mri-seq button').forEach(b => b.classList.toggle('on', b.dataset.seq === q));
    this.level = SEQ[q].level; this.width = SEQ[q].width;
    this.root.querySelector('#seq-note').textContent = SEQ[q].name + '. ' + SEQ[q].note;
    this.syncWindowUI();
    this.draw();
  }
  syncWindowUI() {
    const l = this.root.querySelector('#mri-level'), w = this.root.querySelector('#mri-width');
    l.value = this.level; w.value = this.width;
    const dis = this.seq === 'atlas'; l.disabled = w.disabled = dis;
  }
  setActive(on) { this.active = on; if (on) requestAnimationFrame(() => this.draw()); }
}

// ---------- helpers ----------
function hexRgb(h) { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
function esc(s) { return String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
function gauss(rnd) { let u = rnd() || 1e-9, v = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(6.283185 * v); }
function hash3(x, y, z) { let h = (x * 374761393 + y * 668265263 + z * 2147483647) | 0; h = (h ^ (h >>> 13)) * 1274126177 | 0; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
function vnoise(x, y, z) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const xf = x - xi, yf = y - yi, zf = z - zi;
  const s = (t) => t * t * (3 - 2 * t);
  const u = s(xf), v = s(yf), w = s(zf);
  const l = (a, b, t) => a + (b - a) * t;
  return l(l(l(hash3(xi, yi, zi), hash3(xi + 1, yi, zi), u), l(hash3(xi, yi + 1, zi), hash3(xi + 1, yi + 1, zi), u), v),
    l(l(hash3(xi, yi, zi + 1), hash3(xi + 1, yi, zi + 1), u), l(hash3(xi, yi + 1, zi + 1), hash3(xi + 1, yi + 1, zi + 1), u), v), w);
}
