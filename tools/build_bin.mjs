// Pack geom.bin (centred world-space meshes) into a compact gzip binary for the web viewer.
// Format (after gunzip):
//   u32 magic 'HNA1', u32 headerLen, header JSON (utf8), pad to 4,
//   per structure: [i16 x 3*nv position deltas] [pad4] then per material: indices (u16 or u32 'high-watermark' codes) [pad4]
import fs from 'fs';
import zlib from 'zlib';
import { MeshoptEncoder } from 'meshoptimizer';
await MeshoptEncoder.ready;

const W = '../build/work/';
const OUT = process.argv[2] || '../build/out/';
const meta = JSON.parse(fs.readFileSync(OUT + 'structures.json'));
const gidx = JSON.parse(fs.readFileSync(W + 'geom.json'));
const gbin = fs.readFileSync(W + 'geom.bin');
const f32 = (off, n) => new Float32Array(gbin.buffer.slice(gbin.byteOffset + off, gbin.byteOffset + off + n * 4));
const u32 = (off, n) => new Uint32Array(gbin.buffer.slice(gbin.byteOffset + off, gbin.byteOffset + off + n * 4));

const parts = [];
let size = 0;
const put = (typed) => {
  const b = Buffer.from(typed.buffer, typed.byteOffset, typed.byteLength);
  parts.push(b); size += b.length;
  const pad = (4 - (size % 4)) % 4; if (pad) { parts.push(Buffer.alloc(pad)); size += pad; }
};

const header = { v: 1, s: [] };
const bodies = [];
for (let k = 0; k < meta.length; k++) {
  const g = gidx[k];
  const P = f32(g.pos, g.nv * 3);
  // concatenate all material index lists, reorder for cache + fetch locality
  const lists = g.mats.map(m => u32(m.off, m.n));
  const total = lists.reduce((s, l) => s + l.length, 0);
  const all = new Uint32Array(total);
  let o = 0; for (const l of lists) { all.set(l, o); o += l.length; }
  // reorderMesh reorders triangles too; do it per material range to keep groups intact
  // -> compute a global vertex remap from fetch order over the concatenated list
  const remap = new Int32Array(g.nv).fill(-1);
  let next = 0;
  const outLists = [];
  for (const l of lists) {
    // optimise each list for vertex cache (keeps triangles of this material together)
    const copy = new Uint32Array(l);
    const [rm] = MeshoptEncoder.reorderMesh(copy, true, true); // copy is reordered & remapped in place
    // invert rm to recover original vertex ids: rm[old] = new (local)
    const inv = new Int32Array(rm.length).fill(-1);
    for (let i = 0; i < rm.length; i++) if (rm[i] !== 0xffffffff) inv[rm[i]] = i;
    const orig = new Uint32Array(copy.length);
    for (let i = 0; i < copy.length; i++) orig[i] = inv[copy[i]];
    for (let i = 0; i < orig.length; i++) { const v = orig[i]; if (remap[v] < 0) remap[v] = next++; orig[i] = remap[v]; }
    outLists.push(orig);
  }
  const nv = next;
  const NP = new Float32Array(nv * 3);
  for (let v = 0; v < g.nv; v++) if (remap[v] >= 0) { const d = remap[v]; NP[d * 3] = P[v * 3]; NP[d * 3 + 1] = P[v * 3 + 1]; NP[d * 3 + 2] = P[v * 3 + 2]; }
  // quantise to 0.01 mm grid in cm units (1e-3 cm) -> int range ±32767 cm*1000 ~ ±32cm: fits head/neck
  const Q = 1000;
  const D = new Int16Array(nv * 3);
  let px = 0, py = 0, pz = 0;
  for (let i = 0; i < nv; i++) {
    const x = Math.round(NP[i * 3] * Q / 2), y = Math.round(NP[i * 3 + 1] * Q / 2), z = Math.round(NP[i * 3 + 2] * Q / 2);
    D[i * 3] = x - px; D[i * 3 + 1] = y - py; D[i * 3 + 2] = z - pz; px = x; py = y; pz = z;
  }
  const wide = nv > 65535;
  const enc = outLists.map(l => {
    const E = wide ? new Uint32Array(l.length) : new Uint16Array(l.length);
    let hw = 0;
    for (let i = 0; i < l.length; i++) { const v = l[i]; E[i] = hw - v; if (v === hw) hw++; }
    return E;
  });
  header.s.push({ nv, w: wide ? 1 : 0, m: meta[k].cats.length === g.mats.length ? undefined : undefined, n: outLists.map(l => l.length) });
  bodies.push([D, ...enc]);
}
// material category per primitive: store in header from meta order of mats (structures.json cats may be deduped) -> rebuild from cache
const index = JSON.parse(fs.readFileSync(W + 'cache.json'));
header.s.forEach((h, k) => { delete h.m; });
header.cats = meta.map(m => m.primCats);
const hjson = Buffer.from(JSON.stringify(header));
const head = new Uint32Array([0x31414e48, hjson.length]);
put(head); parts.push(hjson); size += hjson.length; { const pad = (4 - (size % 4)) % 4; if (pad) { parts.push(Buffer.alloc(pad)); size += pad; } }
for (const b of bodies) for (const t of b) put(t);
const raw = Buffer.concat(parts);
const gz = zlib.gzipSync(raw, { level: 9 });
fs.writeFileSync(OUT + 'headneck.bin', gz);
console.log('raw', raw.length, 'gz', gz.length);
