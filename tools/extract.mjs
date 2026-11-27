// Extract head & neck structures from Z-Anatomy FBX files, clip to region,
// weld + simplify, and write a compact cache (index JSON + binary blob).
import fs from 'fs';
import * as THREE from 'three';
import { loadFBX } from './load.mjs';
import { MeshoptSimplifier } from 'meshoptimizer';

await MeshoptSimplifier.ready;

const SRC = '../build/za/Resources/Models/FBX/';
const OUT = '../build/work/';
fs.mkdirSync(OUT, { recursive: true });

const YMIN = 133.6, XMAX = 15.5;
const FILES = ['SkeletalSystem100', 'MuscularSystem100', 'CardioVascular41', 'NervousSystem100',
  'VisceralSystem100', 'Regions of human body100', 'Joints100', 'LymphoidOrgans100'];

const SKIP_NAME = /\.(j|i|t|s|or|ol|er|el|o\d*[lr]?|e\d*[lr]?)$|^\?/;
const SKIP_PATH = new RegExp([
  'Bones of free part of upper limb', 'Scapula', 'Muscles of upper limb', 'Bursae of upper limb',
  'Tendon sheaths', 'Fasciae of upper limb', 'Fasciae of abdomen', 'Fasciae of thorax',
  'Regions of abdomen', 'Lungs', 'Bronchi', 'Thoracic cavity', 'Pulmonary',
  'Lymph nodes of upper limb', 'Thoracic lymph nodes', 'Joints of upper limb', 'Thoracic joints',
  'Costal cartilages', 'Muscles of thorax', 'Thoracic nerves', 'Lumbosacral', 'Superior vena cava',
  'Thymus', 'Sternum', 'Thoracic vertebrae.g/Vertebra T[3-9]', 'Lymph nodes of thorax',
  'Fasciae of thorax', 'Arteries of heart', 'Cardiac veins', 'Heart'
].join('|'));
const SKIP_MAT = /^(Origin|End)-/;

const index = [];
const chunks = [];
let offset = 0;
function push(typed) {
  const buf = Buffer.from(typed.buffer, typed.byteOffset, typed.byteLength);
  // align to 4
  const pad = (4 - (offset % 4)) % 4;
  if (pad) { chunks.push(Buffer.alloc(pad)); offset += pad; }
  const o = offset; chunks.push(buf); offset += buf.length; return o;
}

const v = new THREE.Vector3();
for (const f of FILES) {
  const t0 = Date.now();
  const root = loadFBX(SRC + f + '.fbx');
  let kept = 0, tris = 0, trisOut = 0;
  const meshes = [];
  root.traverse(o => { if (o.isMesh) meshes.push(o); });
  for (const m of meshes) {
    const name = m.name;
    if (SKIP_NAME.test(name)) continue;
    const path = []; let p = m.parent; while (p && p !== root) { path.unshift(p.name); p = p.parent; }
    const pathStr = path.join('/');
    const isRegion = f.startsWith('Regions');
    if (!isRegion && (SKIP_PATH.test(pathStr) || SKIP_PATH.test(name))) continue;
    if (isRegion && /abdomen|Inguinal|Umbilical|Hypochondr|Epigastr|Lumbar|Gluteal|Sacral|lower limb|Regions of foot|arm|forearm|hand|Cubital|Breast|Mammary|Inframammary/i.test(pathStr + '/' + name)) continue;
    const g = m.geometry;
    const pos = g.attributes.position;
    if (pos.count < 40) continue;
    const mats = Array.isArray(m.material) ? m.material : [m.material];
    const groups = g.groups.length ? g.groups : [{ start: 0, count: pos.count, materialIndex: 0 }];
    // world positions
    const wp = new Float32Array(pos.count * 3);
    let ymax = -1e9;
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
      wp[i * 3] = v.x; wp[i * 3 + 1] = v.y; wp[i * 3 + 2] = v.z;
      if (v.y > ymax) ymax = v.y;
    }
    if (ymax < YMIN + 1.0) continue;
    // per-material triangle lists after clipping, with welded vertices
    const key = new Map();
    const outPos = [];
    const byMat = new Map();
    const idxOf = (i) => {
      const x = wp[i * 3], y = wp[i * 3 + 1], z = wp[i * 3 + 2];
      const k = Math.round(x * 2000) + ',' + Math.round(y * 2000) + ',' + Math.round(z * 2000);
      let id = key.get(k);
      if (id === undefined) { id = outPos.length / 3; key.set(k, id); outPos.push(x, y, z); }
      return id;
    };
    const idxAttr = g.index;
    for (const gr of groups) {
      const mat = mats[gr.materialIndex] || mats[0];
      const mname = (mat && mat.name) || 'default';
      if (SKIP_MAT.test(mname)) continue;
      let list = byMat.get(mname); if (!list) { list = []; byMat.set(mname, list); }
      for (let t = gr.start; t < gr.start + gr.count; t += 3) {
        const a = idxAttr ? idxAttr.getX(t) : t, b = idxAttr ? idxAttr.getX(t + 1) : t + 1, c = idxAttr ? idxAttr.getX(t + 2) : t + 2;
        const ya = wp[a * 3 + 1], yb = wp[b * 3 + 1], yc = wp[c * 3 + 1];
        if (ya < YMIN && yb < YMIN && yc < YMIN) continue;
        const xa = Math.abs(wp[a * 3]), xb = Math.abs(wp[b * 3]), xc = Math.abs(wp[c * 3]);
        if (xa > XMAX && xb > XMAX && xc > XMAX) continue;
        const ia = idxOf(a), ib = idxOf(b), ic = idxOf(c);
        if (ia === ib || ib === ic || ia === ic) continue;
        list.push(ia, ib, ic);
      }
      tris += gr.count / 3;
    }
    const P = new Float32Array(outPos);
    const nv = P.length / 3;
    if (nv < 12) continue;
    const matOut = [];
    for (const [mname, list] of byMat) {
      if (list.length < 3) continue;
      let I = new Uint32Array(list);
      const triCount = I.length / 3;
      // simplification target: keep detail on small parts, reduce big ones
      let ratio = triCount > 60000 ? 0.12 : triCount > 20000 ? 0.2 : triCount > 6000 ? 0.32 : triCount > 1500 ? 0.5 : 0.8;
      const target = Math.max(Math.floor(triCount * ratio) * 3, Math.min(I.length, 600 * 3));
      if (target < I.length) {
        const [S] = MeshoptSimplifier.simplify(I, P, 3, target, 0.012, ['LockBorder', 'ErrorAbsolute']);
        if (S.length >= 3) I = S;
      }
      matOut.push({ mat: mname, idx: I });
    }
    if (!matOut.length) continue;
    // compact vertices
    const remap = new Int32Array(nv).fill(-1);
    const compact = [];
    for (const mo of matOut) for (let i = 0; i < mo.idx.length; i++) {
      const o = mo.idx[i];
      if (remap[o] < 0) { remap[o] = compact.length / 3; compact.push(P[o * 3], P[o * 3 + 1], P[o * 3 + 2]); }
      mo.idx[i] = remap[o];
    }
    const CP = new Float32Array(compact);
    const rec = { name, sys: f.replace(/\d+$/, ''), path: pathStr, nv: CP.length / 3, pos: push(CP), mats: [] };
    for (const mo of matOut) { rec.mats.push({ mat: mo.mat, n: mo.idx.length, off: push(new Uint32Array(mo.idx)) }); trisOut += mo.idx.length / 3; }
    index.push(rec); kept++;
  }
  console.log(f, 'kept', kept, 'tris in', Math.round(tris), 'out', trisOut, (Date.now() - t0) + 'ms');
}
fs.writeFileSync(OUT + 'cache.bin', Buffer.concat(chunks));
fs.writeFileSync(OUT + 'cache.json', JSON.stringify(index));
console.log('total structures', index.length, 'bytes', offset);
