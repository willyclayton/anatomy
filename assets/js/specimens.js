// 3D tissue specimens built procedurally: stepped skin block, scalp-to-brain block and a
// cut-away lower first molar. Layers are closed solids; a section plane through the front face
// cuts structures in half so their interiors show (cross-section caps), like a teaching model.
import * as THREE from 'three';
import { makeMaterial, principalAxis } from './engine.js';
import * as T from './textures.js';

// ---------- geometry helpers ----------
// closed slab between two heightfields; groups: 0 top, 1 sides, 2 bottom
function slabGeometry({ x0, x1, z0, z1, top, bot, nx = 96, nz = 64, uUnit = 3, vUnit = 0, X0 = -6, vRange = [0, 1] }) {
  const pos = [], uv = [], idx = [], groups = [];
  const add = (x, y, z, u, v) => { pos.push(x, y, z); uv.push(u, v); return pos.length / 3 - 1; };
  const vOf = (y, x, z) => vUnit ? y / vUnit : vRange[0] + (vRange[1] - vRange[0]) * (y - bot(x, z)) / Math.max(1e-6, top(x, z) - bot(x, z));
  // top
  let start = idx.length;
  const grid = (fn, flip) => {
    const base = pos.length / 3;
    for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
      const x = x0 + (x1 - x0) * i / nx, z = z0 + (z1 - z0) * j / nz;
      add(x, fn(x, z), z, x / uUnit, z / uUnit);
    }
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const a = base + j * (nx + 1) + i, b = a + (nx + 1), c = a + 1, d = b + 1;
      if (!flip) idx.push(a, b, c, c, b, d); else idx.push(a, c, b, c, d, b);
    }
  };
  grid(top, false); groups.push([start, idx.length - start]);
  // sides
  start = idx.length;
  const wall = (n, pt, flip) => {
    const base = pos.length / 3;
    for (let i = 0; i <= n; i++) {
      const [x, z, u] = pt(i / n);
      add(x, bot(x, z), z, u, vOf(bot(x, z), x, z));
      add(x, top(x, z), z, u, vOf(top(x, z), x, z));
    }
    for (let i = 0; i < n; i++) {
      const b0 = base + i * 2, t0 = b0 + 1, b1 = b0 + 2, t1 = b0 + 3;
      if (!flip) idx.push(b0, b1, t0, t0, b1, t1); else idx.push(b0, t0, b1, t0, t1, b1);
    }
  };
  wall(nx, t => [x0 + (x1 - x0) * t, z1, (x0 + (x1 - x0) * t - X0) / uUnit], false);       // front (+z)
  wall(nx, t => [x0 + (x1 - x0) * t, z0, (x0 + (x1 - x0) * t - X0) / uUnit], true);        // back
  wall(nz, t => [x0, z0 + (z1 - z0) * t, (z0 + (z1 - z0) * t) / uUnit], false);            // left (-x)
  wall(nz, t => [x1, z0 + (z1 - z0) * t, (z0 + (z1 - z0) * t) / uUnit], true);             // right
  groups.push([start, idx.length - start]);
  start = idx.length; grid(bot, true); groups.push([start, idx.length - start]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  groups.forEach(([s, c], k) => g.addGroup(s, c, k));
  g.computeVertexNormals();
  return g;
}
// closed tube along a polyline with radius function r(t)
function tubeGeometry(points, radius, { radial = 12, segs = null, closed = true, tension = 0.5 } = {}) {
  const curve = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)), false, 'catmullrom', tension);
  const n = segs || Math.max(8, Math.ceil(curve.getLength() * 10));
  const frames = curve.computeFrenetFrames(n, false);
  const rf = typeof radius === 'function' ? radius : () => radius;
  const pos = [], idx = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, P = curve.getPointAt(t), N = frames.normals[i], B = frames.binormals[i], r = rf(t);
    for (let j = 0; j < radial; j++) { const a = j / radial * Math.PI * 2; const c = Math.cos(a), s = Math.sin(a); pos.push(P.x + r * (c * N.x + s * B.x), P.y + r * (c * N.y + s * B.y), P.z + r * (c * N.z + s * B.z)); }
  }
  for (let i = 0; i < n; i++) for (let j = 0; j < radial; j++) {
    const a = i * radial + j, b = i * radial + (j + 1) % radial, c = a + radial, d = b + radial;
    idx.push(a, b, c, b, d, c);
  }
  if (closed) {
    const s = curve.getPointAt(0), e = curve.getPointAt(1);
    const si = pos.length / 3; pos.push(s.x, s.y, s.z); const ei = si + 1; pos.push(e.x, e.y, e.z);
    for (let j = 0; j < radial; j++) { idx.push(si, (j + 1) % radial, j); const o = n * radial; idx.push(ei, o + j, o + (j + 1) % radial); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}
function sectionLoops(geo, zc) {
  const P = geo.attributes.position.array, I = geo.index ? geo.index.array : null;
  const n = I ? I.length : P.length / 3;
  const q = (v) => Math.round(v * 1e4);
  const adj = new Map(), pts = new Map();
  const cross = (a, b) => {
    // deterministic ordering so shared edges give identical points
    if (P[a * 3] > P[b * 3] || (P[a * 3] === P[b * 3] && P[a * 3 + 1] > P[b * 3 + 1])) { const t = a; a = b; b = t; }
    const za = P[a * 3 + 2] - zc, zb = P[b * 3 + 2] - zc, t = za / (za - zb);
    const x = P[a * 3] + (P[b * 3] - P[a * 3]) * t, y = P[a * 3 + 1] + (P[b * 3 + 1] - P[a * 3 + 1]) * t;
    const k = q(x) + ',' + q(y); if (!pts.has(k)) pts.set(k, new THREE.Vector2(x, y)); return k;
  };
  const link = (k1, k2) => { if (k1 === k2) return; (adj.get(k1) || adj.set(k1, []).get(k1)).push(k2); (adj.get(k2) || adj.set(k2, []).get(k2)).push(k1); };
  for (let t = 0; t < n; t += 3) {
    const v = I ? [I[t], I[t + 1], I[t + 2]] : [t, t + 1, t + 2];
    const s = v.map(i => P[i * 3 + 2] > zc);
    if (s[0] === s[1] && s[1] === s[2]) continue;
    const ks = [];
    for (let e = 0; e < 3; e++) { const a = v[e], b = v[(e + 1) % 3]; if (s[e] !== s[(e + 1) % 3]) ks.push(cross(a, b)); }
    if (ks.length === 2) link(ks[0], ks[1]);
  }
  const seen = new Set(), loops = [];
  for (const start of adj.keys()) {
    if (seen.has(start)) continue;
    const loop = []; let prev = null, cur = start;
    while (cur && !seen.has(cur)) {
      seen.add(cur); loop.push(pts.get(cur));
      const nb = adj.get(cur) || []; const next = nb.find(k => k !== prev && !seen.has(k));
      prev = cur; cur = next;
    }
    if (loop.length >= 3) loops.push(loop);
  }
  return loops;
}
function mergeGeoms(list) {
  const pos = [], idx = []; let off = 0;
  for (const g of list) {
    const p = g.attributes.position.array; for (let i = 0; i < p.length; i++) pos.push(p[i]);
    const ix = g.index.array; for (let i = 0; i < ix.length; i++) idx.push(ix[i] + off);
    off += p.length / 3;
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
const sphere = (r, seg = 20) => new THREE.SphereGeometry(r, seg, Math.round(seg * .7));

// ---------- builder scaffolding ----------
class Specimen {
  constructor(engine, groupName) {
    this.engine = engine; this.group = engine.addGroup(groupName); this.name = groupName;
    this.layers = []; this.parts = []; this.slabMats = [];
  }
  layer(name) { const g = new THREE.Group(); g.userData.base = 0; this.group.add(g); this.layers.push(g); return g; }
  mesh(geo, mat, parent) {
    const m = new THREE.Mesh(geo, mat); m.castShadow = true; m.receiveShadow = true;
    (parent || this.group).add(m); return m;
  }
  part(meshes, info) { const it = this.engine.addExtra(this.name, meshes, info); this.parts.push(it); return it; }
  slab(parent, spec, mats, info) {
    const geo = slabGeometry(spec);
    const m = this.mesh(geo, mats, parent);
    mats.forEach(x => this.slabMats.push(x));
    return this.part(m, { ...info, isSlab: true });
  }
  setOpacity(o) {
    for (const m of this.slabMats) {
      const base = m.userData.baseOpacity ?? (m.userData.baseOpacity = m.opacity);
      const op = Math.min(base, o), tr = op < 0.99;
      if (m.transparent !== tr) m.needsUpdate = true;
      m.transparent = tr; m.opacity = op; m.depthWrite = !tr;
    }
    this.engine.invalidate();
  }
  setExplode(k) { this.layers.forEach((g, i) => { g.position.y = -i * k; }); this.engine.invalidate(); }
  // explicit cross-section caps where structures cross the front face (z = z0)
  addCaps(z0) {
    const zc = z0 + 1e-5;
    for (const part of this.parts) {
      if (part.isSlab) continue;
      for (const mesh of [...part.meshes]) {
        const loops = sectionLoops(mesh.geometry, zc);
        if (!loops.length) continue;
        const mat = [].concat(mesh.material)[0];
        const capMat = makeMaterial(mat.userData.cat || 'other', { color: '#' + mat.color.clone().multiplyScalar(.86).getHexString(), params: { ns: 14, bump: .25, clear: .4, opacity: 1 }, cap: false });
        const pos = [], idx = [];
        for (const loop of loops) {
          const area = Math.abs(THREE.ShapeUtils.area(loop));
          const z = z0 + 0.0015 + 0.0045 / (1 + area * 4);
          const tris = THREE.ShapeUtils.triangulateShape(loop, []);
          const base = pos.length / 3;
          loop.forEach(p => pos.push(p.x, p.y, z));
          tris.forEach(t => idx.push(base + t[0], base + t[1], base + t[2]));
        }
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
        // face +z regardless of loop winding
        const n = new Float32Array(pos.length); for (let i = 2; i < n.length; i += 3) n[i] = 1; g.setAttribute('normal', new THREE.BufferAttribute(n, 3));
        const cap = new THREE.Mesh(g, capMat); capMat.side = THREE.DoubleSide; cap.receiveShadow = true;
        mesh.parent.add(cap); part.meshes.push(cap); this.engine.attachPick(cap, part.id); cap.userData.id = part.id;
      }
    }
    this.clipZ = z0 + 0.008;
  }
  box() { const b = new THREE.Box3(); this.group.updateMatrixWorld(true); this.parts.forEach(p => p.meshes.forEach(m => b.expandByObject(m))); return b; }
}
const tex = (t, cat, params = {}, extra = {}) => makeMaterial(cat, { color: '#ffffff', map: t, bumpMap: t, bumpScale: extra.bump ?? 1.2, params: { ns: 0, ...params } });
const solid = (cat, color, params = {}) => makeMaterial(cat, { color, params });

// =====================================================================
// SKIN BLOCK
// =====================================================================
export function buildSkin(engine) {
  const S = new Specimen(engine, 'skin');
  const X0 = -6, X1 = 6, Z0 = -4, Z1 = 4;
  const surf = (x, z) => 0.025 * Math.sin(x * 2.3 + z * 1.1) + 0.015 * Math.sin(z * 3.7 - x);
  const pap = (x, z) => Math.max(0, Math.sin(x * 6.5) * Math.sin(z * 6.5));
  const dej = (x, z) => -0.43 + 0.12 * pap(x, z) + 0.01 * Math.sin(x * 2 + z);
  const papBot = (x, z) => -0.9 + 0.03 * Math.sin(x * 1.3 + z * .7);
  const retBot = (x, z) => -3.2 + 0.1 * Math.sin(x * 0.9 + z * 1.2) + 0.05 * Math.sin(x * 3.1);
  const lob = (x, z) => { const a = Math.sin(x * 2.2) * Math.sin(z * 2.2 + .5), b = Math.sin(x * 3.7 + 1) * Math.sin(z * 3.3); return 0.09 * Math.abs(a) + 0.05 * Math.abs(b); };
  const hypTop = (x, z) => retBot(x, z) + lob(x, z);
  const hypBot = (x, z) => -6.2 + 0.06 * Math.sin(x * .8 + z);
  const fasBot = (x, z) => hypBot(x, z) - 0.14;
  const musBot = () => -7.6;
  const L = {};
  const crumbs = (...c) => ['Skin', ...c];
  // epidermis strata: each its own slab, small steps so every stratum's surface is exposed
  const corneumBot = (x, z) => surf(x, z) - 0.055, granBot = (x, z) => surf(x, z) - 0.09, basTop = (x, z) => dej(x, z) + 0.05;
  const epiTex = T.texEpidermis();
  L.epi = S.layer('epidermis');
  S.slab(L.epi, { x0: -2.4, x1: X1, z0: Z0, z1: Z1, top: surf, bot: corneumBot, uUnit: 3, vRange: [.86, 1] },
    [tex(T.texSkinSurface(), 'skin', { sss: .4 }), tex(epiTex, 'skin', {}), tex(epiTex, 'skin')],
    { name: 'Stratum corneum', crumbs: crumbs('Epidermis'), desc: '15–20 layers of flattened, dead keratin-filled cells (corneocytes) held in a lipid mortar; the main water barrier. Shed continuously.' });
  S.slab(L.epi, { x0: -2.6, x1: X1, z0: Z0, z1: Z1, top: corneumBot, bot: granBot, uUnit: 3, vRange: [.76, .86] },
    [solid('skin', '#c48a92'), tex(epiTex, 'skin'), tex(epiTex, 'skin')],
    { name: 'Stratum granulosum', crumbs: crumbs('Epidermis'), desc: 'Cells flatten and fill with keratohyalin granules and lamellar bodies that release barrier lipids; nuclei break down here.' });
  S.slab(L.epi, { x0: -2.8, x1: X1, z0: Z0, z1: Z1, top: granBot, bot: basTop, uUnit: 3, vRange: [.14, .76] },
    [solid('skin', '#d9a7bd'), tex(epiTex, 'skin'), tex(epiTex, 'skin')],
    { name: 'Stratum spinosum', crumbs: crumbs('Epidermis'), desc: 'Several layers of polygonal keratinocytes joined by desmosomes (the "spines"). Langerhans cells sit here.' });
  S.slab(L.epi, { x0: -3.0, x1: X1, z0: Z0, z1: Z1, top: basTop, bot: dej, uUnit: 3, vRange: [0, .14] },
    [solid('skin', '#9c6688'), tex(epiTex, 'skin'), tex(epiTex, 'skin')],
    { name: 'Stratum basale', crumbs: crumbs('Epidermis'), desc: 'Single layer of dividing stem cells on the basement membrane; about 1 in 10 cells is a melanocyte. Thick skin of palms and soles adds a stratum lucidum.' });
  // dermis
  L.pap = S.layer('papillary');
  S.slab(L.pap, { x0: -3.8, x1: X1, z0: Z0, z1: Z1, top: dej, bot: papBot, uUnit: 3, vUnit: 1.5 },
    [tex(T.texDermisTop(), 'skin', { sss: .3 }), tex(T.texPapillary(), 'skin', { sss: .2 }), tex(T.texPapillary(), 'skin')],
    { name: 'Papillary dermis', crumbs: crumbs('Dermis'), desc: 'Loose connective tissue forming the dermal papillae that interlock with the rete ridges; rich in capillary loops and touch receptors.' });
  L.ret = S.layer('reticular');
  S.slab(L.ret, { x0: -4.6, x1: X1, z0: Z0, z1: Z1, top: papBot, bot: retBot, uUnit: 4, vUnit: 3 },
    [tex(T.texReticular(), 'skin', { sss: .2 }), tex(T.texReticular(), 'skin', { sss: .2 }), tex(T.texReticular(), 'skin')],
    { name: 'Reticular dermis', crumbs: crumbs('Dermis'), desc: 'Dense irregular connective tissue of interwoven type I collagen and elastic fibres; gives skin its strength and its tension (Langer) lines.' });
  L.hyp = S.layer('hypodermis');
  S.slab(L.hyp, { x0: -5.4, x1: X1, z0: Z0, z1: Z1, top: hypTop, bot: hypBot, uUnit: 4, vUnit: 4 },
    [tex(T.texFat(), 'gland', { sss: .35, clear: .5 }), tex(T.texFat(), 'gland', { sss: .3, clear: .4 }), tex(T.texFat(), 'gland')],
    { name: 'Hypodermis (subcutaneous fat)', crumbs: crumbs('Hypodermis'), desc: 'Lobules of adipocytes in fibrous septa (retinacula cutis) anchoring skin to the deep fascia; insulation, energy store and padding.' });
  L.fas = S.layer('fascia');
  S.slab(L.fas, { x0: -5.8, x1: X1, z0: Z0, z1: Z1, top: hypBot, bot: fasBot, uUnit: 3, vUnit: .5 },
    [tex(T.texFascia(), 'tendon'), tex(T.texFascia(), 'tendon'), tex(T.texFascia(), 'tendon')],
    { name: 'Deep fascia', crumbs: crumbs('Deep tissues'), desc: 'Dense sheet over the muscles. In the scalp this level is the galea aponeurotica instead.' });
  L.mus = S.layer('muscle');
  S.slab(L.mus, { x0: X0, x1: X1, z0: Z0, z1: Z1, top: fasBot, bot: musBot, uUnit: 5, vUnit: 2 },
    [tex(T.texMuscle(), 'muscle', { sss: .4 }), tex(T.texMuscle(), 'muscle', { sss: .3 }), tex(T.texMuscle(), 'muscle')],
    { name: 'Skeletal muscle', crumbs: crumbs('Deep tissues'), desc: 'Muscle beneath the deep fascia; in the face the muscles of expression insert directly into the dermis.' });

  // ---------- appendages ----------
  const M = {
    sheath: solid('skin', '#d39aac', { sss: .3, ns: 18, bump: .3 }), irs: solid('skin', '#e6c487'), shaft: solid('hair', '#2c1d13', { ns: 40, bump: .6, clear: .6 }),
    bulb: solid('skin', '#8a586b'), papilla: solid('skin', '#f0c3bb'), seb: solid('gland', '#ecd38f', { sss: .5, bump: .4, ns: 14, clear: .7 }),
    arrector: solid('muscle', '#a8463e', { ns: 20 }), sweat: solid('gland', '#c8a8d8', { sss: .3, ns: 12 }),
    art: solid('artery', '#a3201b'), vein: solid('vein', '#3d3a78'), lym: solid('mucosa', '#b9d6a6', { opacity: .75 }), nerve: solid('nerve', '#ead9a6'),
    corp: solid('ligament', '#f1e6c8'), corp2: solid('ligament', '#dccaa0'), mel: solid('other', '#3d2015'), merkel: solid('other', '#e9f0f5'),
  };
  const follicles = [[-1.6, Z1, .34, 4.0, 1], [2.3, Z1, .3, 3.6, 1], [0.6, 1.4, .3, 3.8], [-0.6, -1.9, .32, 3.9], [3.7, -1.3, .28, 3.5], [4.9, 2.1, .3, 3.7], [1.6, -3.0, .3, 3.6], [-2.0, 1.0, .33, 3.8], [5.2, -2.8, .3, 3.4]];
  const fparts = { sheath: [], irs: [], shaft: [], bulb: [], pap: [], seb: [], arr: [] };
  for (const [fx, fz, tilt, len, main] of follicles) {
    const dir = new THREE.Vector3(tilt, -1, 0).normalize();
    const top = new THREE.Vector3(fx, surf(fx, fz) + .02, fz), bulb = top.clone().add(dir.clone().multiplyScalar(len));
    const pt = (d) => top.clone().add(dir.clone().multiplyScalar(d)).toArray();
    fparts.sheath.push(tubeGeometry([pt(-0.02), pt(len * .5), pt(len - .1)], t => .2 - .03 * t, { radial: 16 }));
    fparts.irs.push(tubeGeometry([pt(0), pt(len * .5), pt(len - .1)], .125, { radial: 14 }));
    const shaftEnd = top.clone().add(new THREE.Vector3(-dir.x * 2.2 + .3, 2.0, (fz === Z1 ? -.25 : .2)));
    fparts.shaft.push(tubeGeometry([pt(len - .25), pt(len * .5), top.toArray(), top.clone().lerp(shaftEnd, .5).add(new THREE.Vector3(.1, .1, 0)).toArray(), shaftEnd.toArray()], t => .072 - .02 * t, { radial: 10 }));
    const bg = sphere(.34); bg.translate(bulb.x, bulb.y, bulb.z); fparts.bulb.push(bg);
    const pg = sphere(.16); pg.scale(1, 1.3, 1); pg.translate(bulb.x + dir.x * .12, bulb.y - .1, bulb.z); fparts.pap.push(pg);
    // sebaceous gland cluster on the far (−x) side, arrector pili on the +x side
    const sebC = new THREE.Vector3(...pt(1.15)).add(new THREE.Vector3(-.42, 0, 0));
    for (let k = 0; k < 7; k++) {
      const a = k * 2.4, r = .17 + (k % 3) * .035;
      const g = sphere(r, 16); g.translate(sebC.x + Math.cos(a) * .2, sebC.y + Math.sin(a * 1.3) * .22, sebC.z + Math.sin(a) * .18); fparts.seb.push(g);
    }
    const ab = new THREE.Vector3(...pt(1.95)).add(new THREE.Vector3(.2, 0, 0));
    fparts.arr.push(tubeGeometry([ab.toArray(), [ab.x + .7, ab.y + .55, ab.z], [ab.x + 1.35, papBot(ab.x + 1.35, ab.z) + .12, ab.z]], t => .07 - .02 * t, { radial: 10 }));
    void main;
  }
  const L2 = L.ret;
  S.part(S.mesh(mergeGeoms(fparts.shaft), M.shaft, L2), { name: 'Hair shaft', crumbs: crumbs('Appendages'), desc: 'Keratinised medulla, cortex and cuticle. Scalp hair grows about 1 cm a month in the anagen phase.' });
  S.part(S.mesh(mergeGeoms(fparts.sheath), M.sheath, L2), { name: 'Hair follicle (outer root sheath)', crumbs: crumbs('Appendages'), desc: 'Down-growth of the epidermis that encloses the hair; its bulge region holds the stem cells that regenerate the follicle.' });
  S.part(S.mesh(mergeGeoms(fparts.irs), M.irs, L2), { name: 'Inner root sheath', crumbs: crumbs('Appendages'), desc: 'Keratinised sheath that moulds the growing hair and disintegrates at the level of the sebaceous duct.' });
  S.part(S.mesh(mergeGeoms(fparts.bulb), M.bulb, L2), { name: 'Hair bulb (matrix)', crumbs: crumbs('Appendages'), desc: 'Germinative matrix cells and melanocytes that build and pigment the hair.' });
  S.part(S.mesh(mergeGeoms(fparts.pap), M.papilla, L2), { name: 'Hair papilla', crumbs: crumbs('Appendages'), desc: 'Vascular connective tissue papilla that controls the hair growth cycle.' });
  S.part(S.mesh(mergeGeoms(fparts.seb), M.seb, L2), { name: 'Sebaceous gland', crumbs: crumbs('Appendages'), desc: 'Holocrine gland emptying sebum into the follicle; densest on the scalp and face.' });
  const arr = S.mesh(mergeGeoms(fparts.arr), M.arrector, L2); arr.material.userData.u.uAxis.value.set(.7, .7, 0).normalize(); arr.material.userData.u.uFiber.value = 1;
  S.part(arr, { name: 'Arrector pili muscle', crumbs: crumbs('Appendages'), desc: 'Smooth muscle from the follicle bulge to the papillary dermis; sympathetic contraction raises the hair and squeezes out sebum.' });
  // eccrine gland (coil cut by the front face) + spiral duct to a pore
  const gc = new THREE.Vector3(0.9, -3.45, Z1 - .05), coil = [];
  for (let i = 0; i <= 180; i++) { const t = i / 180, a = t * Math.PI * 12; coil.push([gc.x + Math.cos(a) * (.33 + .1 * Math.sin(t * 17)), gc.y + .25 * Math.sin(t * 9) + (t - .5) * .3, gc.z + Math.sin(a) * (.33 + .08 * Math.cos(t * 13))]); }
  const duct = [];
  for (let i = 0; i <= 140; i++) { const t = i / 140, y = gc.y + .3 + (surf(gc.x, gc.z) - gc.y - .3) * t, tight = y > -0.45 ? 2.6 : 1; const a = t * Math.PI * 7 * tight; duct.push([gc.x + .14 * Math.cos(a) + .3 * Math.sin(t * 3), y, gc.z + .14 * Math.sin(a)]); }
  S.part(S.mesh(tubeGeometry(coil, .085, { radial: 10, segs: 600 }), M.sweat, L.ret), { name: 'Eccrine sweat gland', crumbs: crumbs('Appendages'), desc: 'Coiled secretory tubule in the deep dermis; cholinergic sympathetic fibres drive thermoregulatory sweating.' });
  S.part(S.mesh(tubeGeometry(duct, .06, { radial: 10, segs: 500 }), M.sweat, L.ret), { name: 'Sweat duct & pore', crumbs: crumbs('Appendages'), desc: 'The duct spirals through the epidermis to open on the surface as a pore.' });
  // vessels
  const meander = (y, z, amp, ph) => { const p = []; for (let x = X0 + .6; x <= X1 + .001; x += .4) p.push([x, y + amp * Math.sin(x * 1.3 + ph), z + amp * .6 * Math.cos(x * 1.1 + ph)]); return p; };
  const dA = [tubeGeometry(meander(-3.1, Z1, .06, 0), .16), tubeGeometry(meander(-3.05, 0.6, .08, 1), .14), tubeGeometry(meander(-3.15, -2.4, .08, 2), .14)];
  const dV = [tubeGeometry(meander(-3.42, Z1 - .02, .06, 1.5), .21), tubeGeometry(meander(-3.4, 0.0, .08, 2.5), .19)];
  const sA = [tubeGeometry(meander(-0.8, Z1, .03, .4), .07), tubeGeometry(meander(-0.82, -1.2, .03, 1), .07)];
  const sV = [tubeGeometry(meander(-0.92, Z1 - .02, .03, 2), .09)];
  for (const x of [-1.9, 1.4, 4.3]) { dA.push(tubeGeometry([[x, -3.1, Z1], [x + .1, -2, Z1 - .02], [x - .05, -0.82, Z1]], .07)); dV.push(tubeGeometry([[x + .35, -3.4, Z1], [x + .4, -2, Z1 - .02], [x + .3, -0.92, Z1]], .09)); }
  // capillary loops into papillae near the front face and the exposed papillary step
  const capA = [], capV = [];
  const loopAt = (x, zz) => {
    const tip = dej(x, zz) - .05;
    capA.push(tubeGeometry([[x - .07, -0.8, zz], [x - .06, (tip - .8) / 2, zz], [x - .03, tip, zz], [x, tip + .02, zz]], .028, { radial: 6, segs: 16 }));
    capV.push(tubeGeometry([[x, tip + .02, zz], [x + .03, tip, zz], [x + .06, (tip - .9) / 2, zz], [x + .07, -0.92, zz]], .032, { radial: 6, segs: 16 }));
  };
  for (let i = -6; i < 13; i++) { const x = (Math.PI / 2 + Math.PI * 2 * i) / 6.5; if (x > -2.9 && x < X1 - .2) loopAt(x, Z1); }
  for (let i = -6; i < 0; i++) for (let k = -4; k < 5; k++) { const x = (Math.PI / 2 + Math.PI * 2 * i) / 6.5, z = (Math.PI / 2 + Math.PI * 2 * k) / 6.5; if (x > -3.75 && x < -3.05 && z > Z0 + .2 && z < Z1 - .2) loopAt(x, z); }
  S.part(S.mesh(mergeGeoms(dA), M.art, L.ret), { name: 'Cutaneous plexus — arteriole', crumbs: crumbs('Blood supply'), desc: 'Deep arterial network at the dermis–hypodermis junction fed by perforating arteries from the underlying muscle and fascia.' });
  S.part(S.mesh(mergeGeoms(dV), M.vein, L.ret), { name: 'Cutaneous plexus — venule', crumbs: crumbs('Blood supply'), desc: 'Accompanying venous network; in the scalp it drains through emissary veins toward the dural sinuses.' });
  S.part(S.mesh(mergeGeoms(sA.concat(sV)), M.art, L.pap), { name: 'Subpapillary plexus', crumbs: crumbs('Blood supply'), desc: 'Horizontal arteriovenous network at the papillary–reticular junction that feeds the capillary loops and controls skin blood flow for heat loss.' });
  if (capA.length) S.part(S.mesh(mergeGeoms(capA.concat(capV)), M.art, L.pap), { name: 'Capillary loops', crumbs: crumbs('Blood supply'), desc: 'Hairpin capillaries in every dermal papilla nourish the avascular epidermis.' });
  S.part(S.mesh(tubeGeometry(meander(-1.6, Z1 - .03, .05, 3), .1), M.lym, L.ret), { name: 'Lymphatic vessel', crumbs: crumbs('Blood supply'), desc: 'Blind-ending lymphatic capillaries collect interstitial fluid toward the regional nodes.' });
  // nerves & receptors
  S.part(S.mesh(mergeGeoms([tubeGeometry(meander(-2.75, Z1, .05, 4), .11), tubeGeometry([[-.3, -2.75, Z1], [-.2, -1.6, Z1 - .03], [-.35, -.85, Z1]], .05)]), M.nerve, L.ret), { name: 'Cutaneous nerve', crumbs: crumbs('Nerves & receptors'), desc: 'Mixed bundle of sensory and sympathetic (sweat, vasomotor and pilomotor) fibres.' });
  const fne = []; for (const x of [-0.5, -0.25, 3.0]) fne.push(tubeGeometry([[x, -0.88, Z1], [x + .05, -0.6, Z1], [x - .03, dej(x, Z1) + .03, Z1], [x + .02, dej(x, Z1) + .2, Z1]], .022, { radial: 6, segs: 20 }));
  S.part(S.mesh(mergeGeoms(fne), M.nerve, L.pap), { name: 'Free nerve endings', crumbs: crumbs('Nerves & receptors'), desc: 'Unencapsulated endings reaching into the epidermis; pain, temperature and itch.' });
  const mx = (Math.PI / 2 + Math.PI * 2 * 1) / 6.5, mz = Z1;
  const meis = sphere(.07, 16); meis.scale(1, 2.1, 1); meis.translate(mx, dej(mx, mz) - .15, mz);
  S.part(S.mesh(meis, M.corp, L.pap), { name: 'Meissner corpuscle', crumbs: crumbs('Nerves & receptors'), desc: 'Encapsulated, rapidly adapting receptor in the dermal papillae for light discriminative touch.' });
  const pac = []; for (let k = 0; k < 6; k++) { const g = sphere(.36 - k * .055, 24); g.scale(.62, 1, .62); g.rotateZ(.4); g.translate(3.4, -4.7, Z1); pac.push(new THREE.Mesh(g, k % 2 ? M.corp2 : M.corp)); }
  pac.forEach(m => { m.castShadow = true; L.hyp.add(m); });
  S.part(pac, { name: 'Pacinian (lamellar) corpuscle', crumbs: crumbs('Nerves & receptors'), desc: 'Onion-like capsule of 20–60 lamellae around an axon; rapidly adapting, senses vibration and deep pressure.' });
  S.part(S.mesh(tubeGeometry([[3.2, -5.05, Z1], [2.6, -5.4, Z1 - .1], [1.0, -5.5, Z1 - .2]], .06), M.nerve, L.hyp), { name: 'Sensory axon', crumbs: crumbs('Nerves & receptors'), desc: 'Myelinated afferent fibre leaving the lamellar corpuscle.' });
  const ruf = sphere(.12, 16); ruf.scale(3.2, 1, 1); ruf.translate(4.7, -2.0, Z1);
  S.part(S.mesh(ruf, M.corp2, L.ret), { name: 'Ruffini ending', crumbs: crumbs('Nerves & receptors'), desc: 'Spindle-shaped, slowly adapting stretch receptor aligned with dermal collagen.' });
  const mel = []; for (const x of [-1.0, 0.4, 1.9, 3.6, 5.0]) { const g = sphere(.05, 10); g.translate(x, dej(x, Z1) + .03, Z1); mel.push(g); }
  S.part(S.mesh(mergeGeoms(mel), M.mel, L.epi), { name: 'Melanocytes', crumbs: crumbs('Epidermis'), desc: 'Neural-crest cells in the basal layer that pass melanin granules to about 36 neighbouring keratinocytes.' });
  const mk = sphere(.05, 10); mk.translate(2.6, dej(2.6, Z1) + .03, Z1);
  S.part(S.mesh(mk, M.merkel, L.epi), { name: 'Merkel cell', crumbs: crumbs('Nerves & receptors'), desc: 'Slowly adapting touch receptor in the basal layer, contacted by a disc-shaped nerve ending.' });
  S.addCaps(Z1);
  S.view = 'high34';
  return S;
}

// =====================================================================
// SCALP → CORTEX BLOCK
// =====================================================================
export function buildScalp(engine) {
  const S = new Specimen(engine, 'scalp');
  const X0 = -6, X1 = 6, Z0 = -4, Z1 = 4, MID = 4.6;
  const crumbs = (...c) => ['Scalp', ...c];
  const surf = (x, z) => 0.02 * Math.sin(x * 2 + z);
  const sulc = (x, z) => Math.pow(Math.max(0, Math.cos(x * 1.25 + .4 + .15 * Math.sin(z * .8))), 10);
  const cortexTop = (x, z) => -4.62 - 0.75 * sulc(x, z) + .03 * Math.sin(z * 1.7);
  const wmTop = (x, z) => cortexTop(x, z) - 0.85 + 0.45 * sulc(x, z);
  const flat = (y) => () => y;
  const Ls = [];
  const lay = (name) => { const g = S.layer(name); Ls.push(g); return g; };
  const yS = [0, -0.12, -0.55, -1.55, -1.8, -2.25, -2.35, -2.75, -3.45, -3.8, -4.05, -4.1];
  const sl = (parent, x0, top, bot, mats, info, uUnit = 3, vUnit = 0, x1 = X1) => S.slab(parent, { x0, x1, z0: Z0, z1: Z1, top, bot, uUnit, vUnit, nx: 120 }, mats, info);
  const epiTex = T.texEpidermis();
  sl(lay('S'), -1.8, surf, flat(yS[1]), [tex(T.texSkinSurface(), 'skin'), tex(epiTex, 'skin'), tex(epiTex, 'skin')], { name: 'S — Skin: epidermis', crumbs: crumbs('S · Skin'), desc: 'Thin keratinised epidermis of the scalp, the most densely hair-bearing skin in the body.' });
  sl(Ls[0], -2.1, flat(yS[1]), flat(yS[2]), [tex(T.texReticular(), 'skin'), tex(T.texReticular(), 'skin'), tex(T.texReticular(), 'skin')], { name: 'S — Skin: dermis', crumbs: crumbs('S · Skin'), desc: 'Thick dermis containing the upper parts of the hair follicles and many sebaceous glands.' }, 3, 2);
  sl(lay('C'), -2.6, flat(yS[2]), flat(yS[3]), [tex(T.texScalpC(), 'gland', { sss: .3 }), tex(T.texScalpC(), 'gland', { sss: .2 }), tex(T.texScalpC(), 'gland')], { name: 'C — Dense connective tissue', crumbs: crumbs('C · Connective tissue'), desc: 'Fat lobules bound in tough fibrous septa that tie skin to the galea. Vessels and nerves of the scalp run here and are held open when cut, so scalp wounds bleed freely.' }, 4, 1.5);
  sl(lay('A'), -3.1, flat(yS[3]), flat(yS[4]), [tex(T.texGalea(), 'tendon'), tex(T.texGalea(), 'tendon'), tex(T.texGalea(), 'tendon')], { name: 'A — Galea aponeurotica', crumbs: crumbs('A · Aponeurosis'), desc: 'Tendinous sheet joining frontalis and occipitalis. A transverse cut through it gapes because the muscles pull it apart.' }, 3, .6);
  sl(lay('L'), -3.5, flat(yS[4]), flat(yS[5]), [tex(T.texLoose(), 'fascia', { opacity: 1 }), tex(T.texLoose(), 'fascia', { opacity: 1 }), tex(T.texLoose(), 'fascia', { opacity: 1 })], { name: 'L — Loose areolar tissue', crumbs: crumbs('L · Loose areolar tissue'), desc: 'Sliding plane under the scalp proper; the "danger zone" where blood and infection spread and reach the dural sinuses through emissary veins.' }, 2, .8);
  sl(lay('P'), -3.8, flat(yS[5]), flat(yS[6]), [solid('tendon', '#e8ddcb'), solid('tendon', '#e8ddcb'), solid('tendon', '#e8ddcb')], { name: 'P — Pericranium', crumbs: crumbs('P · Pericranium'), desc: 'Periosteum of the outer skull, fixed at the sutures, so a cephalohaematoma stays within one bone.' });
  const bone = lay('skull');
  sl(bone, -4.1, flat(yS[6]), flat(yS[7]), [tex(T.texCompact(), 'bone'), tex(T.texCompact(), 'bone'), tex(T.texCompact(), 'bone')], { name: 'Outer table', crumbs: crumbs('Skull'), desc: 'Compact bone forming the outer surface of the calvaria.' }, 3, 1);
  sl(bone, -4.4, flat(yS[7]), flat(yS[8]), [tex(T.texDiploe(), 'bone'), tex(T.texDiploe(), 'bone'), tex(T.texDiploe(), 'bone')], { name: 'Diploë', crumbs: crumbs('Skull'), desc: 'Spongy bone between the tables, with red marrow and diploic veins.' }, 3, 1.5);
  sl(bone, -4.7, flat(yS[8]), flat(yS[9]), [tex(T.texCompact(), 'bone'), tex(T.texCompact(), 'bone'), tex(T.texCompact(), 'bone')], { name: 'Inner table', crumbs: crumbs('Skull'), desc: 'Thinner, more brittle compact bone grooved by the meningeal vessels.' }, 3, 1);
  const men = lay('meninges');
  sl(men, -5.0, flat(yS[9]), flat(yS[10]), [tex(T.texDura(), 'dura', { opacity: 1 }), tex(T.texDura(), 'dura', { opacity: 1 }), tex(T.texDura(), 'dura', { opacity: 1 })], { name: 'Dura mater', crumbs: crumbs('Meninges'), desc: 'Tough outer meninx: a periosteal layer on the bone and a meningeal layer that folds inward as the falx and tentorium.' }, 3, .6);
  sl(men, -5.2, flat(yS[10]), flat(yS[11]), [solid('dura', '#e7e3dc', { opacity: .7 }), solid('dura', '#e7e3dc', { opacity: .7 }), solid('dura', '#e7e3dc', { opacity: .7 })], { name: 'Arachnoid mater', crumbs: crumbs('Meninges'), desc: 'Thin avascular membrane bridging over the sulci; the subdural space between it and the dura is only a potential space.' });
  const csfSlab = (x0, x1) => S.slab(men, { x0, x1, z0: Z0, z1: Z1, top: flat(yS[11]), bot: (x, z) => cortexTop(x, z) + .02, nx: 140 }, [solid('csf', '#a9cde6', { opacity: .35 }), solid('csf', '#a9cde6', { opacity: .35 }), solid('csf', '#a9cde6', { opacity: .35 })],
    { name: 'Subarachnoid space (CSF)', crumbs: crumbs('Meninges'), desc: 'Cerebrospinal fluid around the brain, containing the cerebral arteries and veins; bleeding here is a subarachnoid haemorrhage.' });
  csfSlab(-5.4, MID - .2); csfSlab(MID + .2, X1);
  const brain = lay('brain');
  const hemi = (x0, x1, wx0) => {
    S.slab(brain, { x0, x1, z0: Z0, z1: Z1, top: (x, z) => cortexTop(x, z) + .02, bot: cortexTop, nx: 160 }, [solid('cortex', '#e0a39a', { opacity: .85 }), solid('cortex', '#e0a39a'), solid('cortex', '#e0a39a')], { name: 'Pia mater', crumbs: crumbs('Meninges'), desc: 'Delicate vascular membrane adherent to the brain, following every gyrus and sulcus.' });
    S.slab(brain, { x0, x1, z0: Z0, z1: Z1, top: cortexTop, bot: wmTop, nx: 160, uUnit: 2, vUnit: 1 }, [tex(T.texCortex(), 'cortex', { sss: .35 }), tex(T.texCortex(), 'cortex', { sss: .3 }), tex(T.texCortex(), 'cortex')], { name: 'Cerebral cortex (grey matter)', crumbs: crumbs('Brain'), desc: 'Six-layered neocortex, 2–4 mm thick, folded into gyri and sulci that triple its surface area.' });
    S.slab(brain, { x0: wx0, x1, z0: Z0, z1: Z1, top: wmTop, bot: flat(-7.6), nx: 160, uUnit: 3, vUnit: 2 }, [tex(T.texWhite(), 'whitematter'), tex(T.texWhite(), 'whitematter'), tex(T.texWhite(), 'whitematter')], { name: 'White matter', crumbs: crumbs('Brain'), desc: 'Myelinated association, commissural and projection fibres.' });
  };
  hemi(-5.7, MID - .25, -6.0); hemi(MID + .25, X1, MID + .25);
  // falx + superior sagittal sinus at the midline
  const falx = new THREE.BoxGeometry(.12, 3.3, Z1 - Z0); falx.translate(MID, -5.95, 0);
  S.part(S.mesh(falx, solid('dura', '#dccaa6', { opacity: 1 }), men), { name: 'Falx cerebri', crumbs: crumbs('Dural folds'), desc: 'Sickle-shaped fold of meningeal dura between the cerebral hemispheres.' });
  const tri = new THREE.Shape([new THREE.Vector2(MID - .5, -3.84), new THREE.Vector2(MID + .5, -3.84), new THREE.Vector2(MID, -4.42)]);
  const sinus = new THREE.ExtrudeGeometry(tri, { depth: Z1 - Z0, bevelEnabled: false }); sinus.translate(0, 0, Z0);
  const sm = S.mesh(sinus, solid('vein', '#3a3670'), men);
  S.part(sm, { name: 'Superior sagittal sinus', crumbs: crumbs('Dural venous sinuses'), desc: 'Triangular venous channel between the dural layers along the midline; receives the superior cerebral veins and CSF.' });
  const gran = []; for (let k = 0; k < 9; k++) { const g = sphere(.11 + (k % 3) * .03, 12); g.translate(MID - .15 + (k % 3) * .12, -4.12 + Math.floor(k / 3) * .09, Z1 - .05 - (k % 2) * .4); gran.push(g); }
  S.part(S.mesh(mergeGeoms(gran), solid('csf', '#e3edf3', { opacity: 1 }), men), { name: 'Arachnoid granulations', crumbs: crumbs('Meninges'), desc: 'Tufts of arachnoid pushing into the sinus, where CSF is absorbed into venous blood.' });
  const vein = solid('vein', '#3d3a78'), art = solid('artery', '#a3201b'), nerve = solid('nerve', '#ead9a6');
  S.part(S.mesh(tubeGeometry([[3.0, cortexTop(3.0, Z1) + .05, Z1], [3.5, -4.25, Z1 - .2], [4.1, -4.05, Z1 - .5], [MID - .2, -3.98, Z1 - .9]], .11), vein, men), { name: 'Bridging vein', crumbs: crumbs('Veins'), desc: 'Superior cerebral vein crossing the subdural space to the sinus; torn in acceleration injuries, causing a subdural haematoma.' });
  S.part(S.mesh(tubeGeometry([[3.4, -1.1, Z1], [3.6, -2.0, Z1 - .1], [3.9, -3.1, Z1 - .2], [MID - .25, -3.85, Z1 - .5]], .09), vein, bone), { name: 'Emissary vein', crumbs: crumbs('Veins'), desc: 'Valveless vein through a skull foramen linking scalp veins with the dural sinuses.' });
  S.part(S.mesh(tubeGeometry([[-4.3, -3.1, Z1], [-2, -3.05, Z1 - .02], [0.5, -3.12, Z1], [3.0, -3.1, Z1 - .02]], .1), vein, bone), { name: 'Diploic vein', crumbs: crumbs('Veins'), desc: 'Valveless vein in a channel within the diploë.' });
  S.part(S.mesh(tubeGeometry([[-1.6, -3.9, Z0], [-1.6, -3.9, Z1]], .13), art, men), { name: 'Middle meningeal artery', crumbs: crumbs('Arteries'), desc: 'Runs between dura and bone; tearing it under a temporal fracture causes an extradural haematoma.' });
  S.part(S.mesh(tubeGeometry([[-1.25, -3.9, Z0], [-1.25, -3.9, Z1]], .15), vein, men), { name: 'Middle meningeal vein', crumbs: crumbs('Veins'), desc: 'Accompanies the artery in the same groove of the inner table.' });
  S.part(S.mesh(tubeGeometry([[-0.6, -1.0, Z0], [-0.5, -1.05, 0], [-0.6, -1.0, Z1]], .16), art, Ls[2]), { name: 'Superficial temporal artery (branch)', crumbs: crumbs('Arteries'), desc: 'Scalp arteries — superficial temporal, occipital, posterior auricular, supraorbital and supratrochlear — anastomose freely in layer C.' });
  S.part(S.mesh(tubeGeometry([[0.15, -1.08, Z0], [0.2, -1.1, 0], [0.15, -1.08, Z1]], .2), vein, Ls[2]), { name: 'Scalp vein', crumbs: crumbs('Veins'), desc: 'Superficial temporal vein draining to the retromandibular vein.' });
  S.part(S.mesh(tubeGeometry([[1.0, -1.15, Z0], [1.05, -1.15, 0], [1.0, -1.15, Z1]], .09), nerve, Ls[2]), { name: 'Scalp nerve', crumbs: crumbs('Nerves'), desc: 'Auriculotemporal, greater occipital and supraorbital branches run in the connective-tissue layer.' });
  S.part(S.mesh(tubeGeometry([[-1.0, -4.4, Z0], [-1.0, -4.4, Z1]], .12), art, men), { name: 'Cerebral artery (cortical branch)', crumbs: crumbs('Arteries'), desc: 'Branches of the cerebral arteries run in the subarachnoid space before piercing the pia.' });
  S.part(S.mesh(tubeGeometry([[1.2, -4.35, Z0], [1.2, -4.35, Z1]], .15), vein, men), { name: 'Superficial cerebral vein', crumbs: crumbs('Veins'), desc: 'Drains the cortex toward the superior sagittal sinus.' });
  // hair follicles
  const fol = [], sh = [];
  for (let i = 0; i < 14; i++) {
    const x = -1.5 + i * .55 + (i % 3) * .07, z = i % 3 === 0 ? Z1 : (i % 3 === 1 ? 1.5 : -1.8);
    const d = new THREE.Vector3(.25, -1, 0).normalize(), top = new THREE.Vector3(x, .02, z), bot = top.clone().add(d.clone().multiplyScalar(1.45));
    fol.push(tubeGeometry([top.toArray(), bot.toArray()], t => .11 + .05 * t, { radial: 12 }));
    const b = sphere(.17, 14); b.translate(bot.x, bot.y, bot.z); fol.push(b);
    const end = top.clone().add(new THREE.Vector3(-.6, 1.9, z === Z1 ? -.2 : .2));
    sh.push(tubeGeometry([bot.toArray(), top.toArray(), top.clone().lerp(end, .5).add(new THREE.Vector3(.15, 0, 0)).toArray(), end.toArray()], t => .045 - .015 * t, { radial: 8 }));
  }
  S.part(S.mesh(mergeGeoms(fol), solid('skin', '#cf95a8', { sss: .3 }), Ls[0]), { name: 'Hair follicle', crumbs: crumbs('S · Skin'), desc: 'Scalp follicles reach into layer C; their bulbs survive superficial burns and abrasions.' });
  S.part(S.mesh(mergeGeoms(sh), solid('hair', '#2c1d13', { clear: .6 }), Ls[0]), { name: 'Hair', crumbs: crumbs('S · Skin'), desc: 'About 100 000 terminal hairs on the adult scalp.' });
  S.addCaps(Z1);
  S.view = 'high34';
  return S;
}

// =====================================================================
// MOLAR SECTION
// =====================================================================
function revolve(profile, { seg = 72, ex = 1, ez = 1, mod = null, cap = true } = {}) {
  // profile: [[r, y], ...] from bottom to top; closed solid of revolution (elliptical: ex, ez)
  const pos = [], idx = [], n = profile.length;
  for (let i = 0; i < n; i++) for (let j = 0; j < seg; j++) {
    const a = j / seg * Math.PI * 2, [r, y] = profile[i];
    const k = mod ? mod(a, i / (n - 1), y) : 0;
    pos.push(Math.cos(a) * r * ex, y + k, Math.sin(a) * r * ez);
  }
  for (let i = 0; i < n - 1; i++) for (let j = 0; j < seg; j++) {
    const a = i * seg + j, b = i * seg + (j + 1) % seg, c = a + seg, d = b + seg;
    idx.push(a, c, b, b, c, d);
  }
  if (cap) {
    const b0 = pos.length / 3; pos.push(0, profile[0][1], 0);
    const t0 = b0 + 1; const tp = profile[n - 1]; pos.push(0, tp[1] + (mod ? mod(0, 1, tp[1]) * 0 : 0), 0);
    for (let j = 0; j < seg; j++) { idx.push(b0, j, (j + 1) % seg); const o = (n - 1) * seg; idx.push(t0, o + (j + 1) % seg, o + j); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
export function buildMolar(engine) {
  const S = new Specimen(engine, 'molar');
  const crumbs = (...c) => ['Lower first molar', ...c];
  const g = S.group;
  // crown: elliptical solid with five cusps on the occlusal table
  const cusps = [[0.8, -0.75], [2.4, -0.75], [3.6, 0], [0.8, 0.75], [2.4, 0.75]].map(([a, s]) => [a, s]);
  const cuspMod = (scale) => (a, t, y) => {
    if (t < .7) return 0;
    let h = 0; const w = (t - .7) / .3;
    for (const [ca] of cusps) { const d = Math.atan2(Math.sin(a - ca), Math.cos(a - ca)); h += Math.exp(-d * d * 5) * .9; }
    return (h - .45) * w * scale;
  };
  const crownProfile = (k, top) => [[3.6 * k, 6.4], [4.4 * k, 7.6], [5.0 * k, 9.0], [5.2 * k, 10.0], [5.0 * k, 11.2], [4.3 * k, 12.2], [3.2 * k, top - .3], [1.6 * k, top], [0.01, top - .5]];
  const enamel = revolve(crownProfile(1, 13.4), { ex: 1.05, ez: 1.0, mod: cuspMod(1) });
  const dentinCrown = revolve(crownProfile(.8, 12.4).map(([r, y]) => [r, y - .1]).concat([]), { ex: 1.05, ez: 1.0, mod: cuspMod(.8) });
  const trunk = revolve([[3.3, 4.6], [3.6, 5.6], [3.8, 6.6], [4.1, 8.0], [0.01, 8.2]], { ex: 1.05, ez: 1.0 });
  const root = (x0, bend, scale = 1, y0 = 6.2) => tubeGeometry([[x0, y0, 0], [x0 + bend * .3, 3, 0], [x0 + bend, -0.5, 0], [x0 + bend * 1.6, -4.6, 0]], t => (1.85 - 1.5 * t * t) * scale + (scale - 1) * .6, { radial: 28, segs: 60 });
  const M = {
    enamel: solid('enamel', '#f4f0e6'), dentin: solid('dentin', '#ead7a8'), pulp: solid('mucosa', '#d4646c', { sss: .4 }), cementum: solid('root', '#dcc58e'),
    pdl: solid('ligament', '#b7656a'), dura: solid('bone', '#f6efdc'), bone: solid('bone', '#d9c6a0', { ns: 14, bump: .8 }), gum: solid('gingiva', '#dc8689'),
    canal: solid('other', '#3a2422'), art: solid('artery', '#a3201b'), vein: solid('vein', '#3d3a78'), nerve: solid('nerve', '#ead9a6'),
  };
  S.part(S.mesh(enamel, M.enamel, g), { name: 'Enamel', crumbs: crumbs('Crown'), desc: '96% hydroxyapatite in rod-like prisms; the hardest tissue in the body. Acellular, so it cannot regenerate.' });
  S.part([S.mesh(dentinCrown, M.dentin, g), S.mesh(trunk, M.dentin, g), S.mesh(root(-2.5, -.5), M.dentin, g), S.mesh(root(2.5, .6), M.dentin, g)], { name: 'Dentin', crumbs: crumbs('Tooth'), desc: '70% mineral, permeated by dentinal tubules containing odontoblast processes; transmits stimuli to the pulp.' });
  const pulpCh = revolve([[1.6, 6.0], [2.3, 7.0], [2.4, 8.4], [2.0, 9.6], [1.1, 10.2], [0.01, 9.9]], { ex: 1.1, ez: .9, mod: (a, t) => t > .55 ? (Math.exp(-((Math.atan2(Math.sin(a - .8), Math.cos(a - .8))) ** 2) * 6) + Math.exp(-((Math.atan2(Math.sin(a - 2.4), Math.cos(a - 2.4))) ** 2) * 6)) * 1.0 * (t - .55) / .45 : 0 });
  S.part(S.mesh(pulpCh, M.pulp, g), { name: 'Pulp chamber & horns', crumbs: crumbs('Pulp'), desc: 'Loose connective tissue with odontoblasts, vessels and nerves; pulp horns extend under each cusp.' });
  const canal = (x0, bend) => tubeGeometry([[x0 * .6, 6.4, 0], [x0 + bend * .3, 3, 0], [x0 + bend, -0.5, 0], [x0 + bend * 1.6, -4.5, 0]], t => .5 - .38 * t, { radial: 16, segs: 50 });
  S.part([S.mesh(canal(-2.5, -.5), M.pulp, g), S.mesh(canal(2.5, .6), M.pulp, g)], { name: 'Root canals', crumbs: crumbs('Pulp'), desc: 'Pulp canals through each root, ending at the apical foramen. Lower first molars have two roots and usually three canals.' });
  S.part([S.mesh(root(-2.5, -.5, 1.07, 6.0), M.cementum, g), S.mesh(root(2.5, .6, 1.07, 6.0), M.cementum, g)], { name: 'Cementum', crumbs: crumbs('Root'), desc: 'Thin bone-like layer covering the root that anchors the periodontal ligament fibres.' });
  S.part([S.mesh(root(-2.5, -.5, 1.12, 4.3), M.pdl, g), S.mesh(root(2.5, .6, 1.12, 4.3), M.pdl, g)], { name: 'Periodontal ligament', crumbs: crumbs('Periodontium'), desc: 'Collagen fibres 0.15–0.38 mm wide suspending the tooth in its socket, with proprioceptors that sense bite force.' });
  S.part([S.mesh(root(-2.5, -.5, 1.19, 4.2), M.dura, g), S.mesh(root(2.5, .6, 1.19, 4.2), M.dura, g)], { name: 'Lamina dura', crumbs: crumbs('Periodontium'), desc: 'Compact bone lining the socket; seen as a white line on dental radiographs.' });
  const boneG = new THREE.BoxGeometry(18, 15, 12.6, 1, 1, 1); boneG.translate(0, -3.0, 0);
  S.part(S.mesh(boneG, M.bone, g), { name: 'Alveolar bone', crumbs: crumbs('Periodontium'), desc: 'Cancellous bone of the mandible supporting the sockets; resorbs after tooth loss.' });
  const gum = new THREE.LatheGeometry([[4.05, 6.6], [4.8, 4.45], [8.95, 4.45], [8.95, 5.05], [5.4, 6.2], [4.5, 7.3], [4.05, 6.6]].map(([r, y]) => new THREE.Vector2(r, y)), 72);
  gum.scale(1.02, 1, .72); gum.computeVertexNormals();
  S.part(S.mesh(gum, M.gum, g), { name: 'Gingiva', crumbs: crumbs('Periodontium'), desc: 'Free gingiva collars the neck of the tooth around the 0.5–3 mm gingival sulcus; attached gingiva binds to the alveolar bone.' });
  const canalG = tubeGeometry([[-8.92, -7.2, 0], [8.92, -7.2, 0]], 1.15, { radial: 32, segs: 4 });
  S.part(S.mesh(canalG, M.canal, g), { name: 'Mandibular canal', crumbs: crumbs('Neurovascular supply'), desc: 'Bony canal from the mandibular foramen to the mental foramen.' });
  S.part(S.mesh(tubeGeometry([[-8.1, -6.85, -.15], [8.1, -6.85, -.15]], .36, { radial: 20, segs: 4 }), M.art, g), { name: 'Inferior alveolar artery', crumbs: crumbs('Neurovascular supply'), desc: 'Branch of the maxillary artery; gives dental branches into each root apex.' });
  S.part(S.mesh(tubeGeometry([[-8.1, -7.55, .1], [8.1, -7.55, .1]], .42, { radial: 20, segs: 4 }), M.vein, g), { name: 'Inferior alveolar vein', crumbs: crumbs('Neurovascular supply'), desc: 'Drains to the pterygoid venous plexus.' });
  S.part(S.mesh(tubeGeometry([[-8.1, -7.15, .35], [8.1, -7.15, .35]], .4, { radial: 20, segs: 4 }), M.nerve, g), { name: 'Inferior alveolar nerve', crumbs: crumbs('Neurovascular supply'), desc: 'Supplies all lower teeth (V3); the target of the inferior alveolar nerve block.' });
  const apical = [tubeGeometry([[-2.5 - .8, -4.5, 0], [-3.2, -5.6, 0], [-3.3, -6.8, -.1]], .1, { radial: 8 }), tubeGeometry([[2.5 + .96, -4.5, 0], [3.6, -5.6, 0], [3.7, -6.8, -.1]], .1, { radial: 8 })];
  S.part(S.mesh(mergeGeoms(apical), M.art, g), { name: 'Dental (apical) vessels', crumbs: crumbs('Neurovascular supply'), desc: 'Pulpal artery, vein and nerve enter each root through the apical foramen.' });
  S.clipZ = 0;
  S.view = 'front34';
  return S;
}
