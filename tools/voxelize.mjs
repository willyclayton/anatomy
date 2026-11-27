// Voxelize the head & neck meshes into a 1 mm label volume for MRI-style slices.
import fs from 'fs';
import zlib from 'zlib';

const W = '../build/work/';
const OUT = process.argv[2] || '../build/out/';
const meta = JSON.parse(fs.readFileSync(OUT + 'structures.json'));
const gidx = JSON.parse(fs.readFileSync(W + 'geom.json'));
const gbin = fs.readFileSync(W + 'geom.bin');
const f32 = (off, n) => new Float32Array(gbin.buffer.slice(gbin.byteOffset + off, gbin.byteOffset + off + n * 4));
const u32 = (off, n) => new Uint32Array(gbin.buffer.slice(gbin.byteOffset + off, gbin.byteOffset + off + n * 4));

const H = 0.1; // cm (1 mm)
const ORIGIN = [-15.5, -19.0, -14.0];
const NX = 310, NY = 390, NZ = 270; // x: -15.5..15.5, y: -19..20, z: -14..13
const N = NX * NY * NZ;
const vid = (x, y, z) => x + NX * (z + NZ * y); // axial planes (const y) contiguous
const YCUT = 133.6 - 153; // clipping height (local coords)

// special labels (after structure ids)
const NS = meta.length;
const L_FAT = NS + 1, L_CSF = NS + 2, L_AIR = NS + 3, L_SINUS = NS + 4, L_SKIN_GENERIC = NS + 5;

const label = new Uint16Array(N);
const skinShell = new Uint16Array(N); // skin region id + 1

function geomOf(k, skipMat) {
  const g = gidx[k];
  const P = f32(g.pos, g.nv * 3);
  const I = [];
  g.mats.forEach((m, j) => { if (!skipMat || !skipMat.test(meta[k].pm[j])) I.push(u32(m.off, m.n)); });
  const total = I.reduce((s, a) => s + a.length, 0);
  const all = new Uint32Array(total); let o = 0; for (const a of I) { all.set(a, o); o += a.length; }
  return { P, I: all, nv: g.nv };
}

function boundaryRatio(P, I) {
  const edges = new Map();
  for (let t = 0; t < I.length; t += 3) {
    for (let e = 0; e < 3; e++) {
      const a = I[t + e], b = I[t + (e + 1) % 3];
      const k = a < b ? a * 4294967296 + b : b * 4294967296 + a;
      edges.set(k, (edges.get(k) || 0) + 1);
    }
  }
  let bnd = 0, tot = 0;
  for (const [k, c] of edges) {
    const a = Math.floor(k / 4294967296), b = k % 4294967296;
    if (P[a * 3 + 1] < YCUT + 0.4 && P[b * 3 + 1] < YCUT + 0.4) continue; // cut edge
    tot++; if (c === 1) bnd++;
  }
  return tot ? bnd / tot : 1;
}

// parity fill along one axis; returns Uint8 vote volume increment over local box
function parityAxis(P, I, box, axis, votes) {
  const [x0, y0, z0, x1, y1, z1] = box; // inclusive voxel index bounds
  const dims = [x1 - x0 + 1, y1 - y0 + 1, z1 - z0 + 1];
  const u = (axis + 1) % 3, v = (axis + 2) % 3;
  const lo = [x0, y0, z0];
  const nu = dims[u], nvv = dims[v], na = dims[axis];
  const cols = new Array(nu * nvv);
  const eu = 1.234567e-4, ev = 2.345678e-4;
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;
    const au = P[a + u], av = P[a + v], bu = P[b + u], bv = P[b + v], cu = P[c + u], cv = P[c + v];
    const minu = Math.min(au, bu, cu), maxu = Math.max(au, bu, cu), minv = Math.min(av, bv, cv), maxv = Math.max(av, bv, cv);
    let iu0 = Math.ceil((minu - ORIGIN[u]) / H - 0.5 - eu) - lo[u], iu1 = Math.floor((maxu - ORIGIN[u]) / H - 0.5 - eu) - lo[u];
    let iv0 = Math.ceil((minv - ORIGIN[v]) / H - 0.5 - ev) - lo[v], iv1 = Math.floor((maxv - ORIGIN[v]) / H - 0.5 - ev) - lo[v];
    if (iu0 < 0) iu0 = 0; if (iv0 < 0) iv0 = 0; if (iu1 >= nu) iu1 = nu - 1; if (iv1 >= nvv) iv1 = nvv - 1;
    if (iu0 > iu1 || iv0 > iv1) continue;
    const det = (bu - au) * (cv - av) - (cu - au) * (bv - av);
    if (Math.abs(det) < 1e-12) continue;
    for (let iu = iu0; iu <= iu1; iu++) {
      const pu = ORIGIN[u] + (iu + lo[u] + 0.5) * H + eu;
      for (let iv = iv0; iv <= iv1; iv++) {
        const pv = ORIGIN[v] + (iv + lo[v] + 0.5) * H + ev;
        const w1 = ((pu - au) * (cv - av) - (cu - au) * (pv - av)) / det;
        const w2 = ((bu - au) * (pv - av) - (pu - au) * (bv - av)) / det;
        const w0 = 1 - w1 - w2;
        if (w0 < 0 || w1 < 0 || w2 < 0) continue;
        const pa = w0 * P[a + axis] + w1 * P[b + axis] + w2 * P[c + axis];
        const ci = iu + nu * iv;
        (cols[ci] || (cols[ci] = [])).push(pa);
      }
    }
  }
  for (let ci = 0; ci < cols.length; ci++) {
    const list = cols[ci]; if (!list || list.length < 2) continue;
    list.sort((p, q) => p - q);
    const iu = ci % nu, iv = (ci / nu) | 0;
    for (let k = list.length - 2; k >= 0; k -= 2) {
      let ia0 = Math.ceil((list[k] - ORIGIN[axis]) / H - 0.5) - lo[axis];
      let ia1 = Math.floor((list[k + 1] - ORIGIN[axis]) / H - 0.5) - lo[axis];
      if (ia0 < 0) ia0 = 0; if (ia1 >= na) ia1 = na - 1;
      for (let ia = ia0; ia <= ia1; ia++) {
        const c3 = [0, 0, 0]; c3[axis] = ia; c3[u] = iu; c3[v] = iv;
        votes[c3[0] + dims[0] * (c3[1] + dims[1] * c3[2])]++;
      }
    }
  }
}

function localBox(P) {
  let mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
  for (let i = 0; i < P.length; i += 3) for (let k = 0; k < 3; k++) { if (P[i + k] < mn[k]) mn[k] = P[i + k]; if (P[i + k] > mx[k]) mx[k] = P[i + k]; }
  const D = [NX, NY, NZ];
  const b = [];
  for (let k = 0; k < 3; k++) b[k] = Math.max(0, Math.floor((mn[k] - ORIGIN[k]) / H) - 1);
  for (let k = 0; k < 3; k++) b[k + 3] = Math.min(D[k] - 1, Math.ceil((mx[k] - ORIGIN[k]) / H) + 1);
  return b;
}

function fillClosed(P, I) {
  const box = localBox(P);
  const dims = [box[3] - box[0] + 1, box[4] - box[1] + 1, box[5] - box[2] + 1];
  if (dims.some(d => d <= 0)) return new Int32Array(0);
  const votes = new Uint8Array(dims[0] * dims[1] * dims[2]);
  parityAxis(P, I, box, 0, votes);
  parityAxis(P, I, box, 1, votes);
  parityAxis(P, I, box, 2, votes);
  const out = [];
  for (let z = 0; z < dims[2]; z++) for (let y = 0; y < dims[1]; y++) for (let x = 0; x < dims[0]; x++) {
    if (votes[x + dims[0] * (y + dims[1] * z)] >= 2) out.push(vid(x + box[0], y + box[1], z + box[2]));
  }
  return Int32Array.from(out);
}

function rasterSurface(P, I) {
  const set = new Set();
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;
    const lab = Math.hypot(P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]);
    const lac = Math.hypot(P[c] - P[a], P[c + 1] - P[a + 1], P[c + 2] - P[a + 2]);
    const lbc = Math.hypot(P[c] - P[b], P[c + 1] - P[b + 1], P[c + 2] - P[b + 2]);
    const n = Math.max(1, Math.ceil(Math.max(lab, lac, lbc) / (H * 0.5)));
    for (let i = 0; i <= n; i++) for (let j = 0; j <= n - i; j++) {
      const u = i / n, v = j / n, w = 1 - u - v;
      const x = w * P[a] + u * P[b] + v * P[c], y = w * P[a + 1] + u * P[b + 1] + v * P[c + 1], z = w * P[a + 2] + u * P[b + 2] + v * P[c + 2];
      const ix = Math.floor((x - ORIGIN[0]) / H), iy = Math.floor((y - ORIGIN[1]) / H), iz = Math.floor((z - ORIGIN[2]) / H);
      if (ix < 0 || iy < 0 || iz < 0 || ix >= NX || iy >= NY || iz >= NZ) continue;
      set.add(vid(ix, iy, iz));
    }
  }
  return Int32Array.from(set);
}

const t0 = Date.now();
const closed = [], sheets = [];
const skinSoup = [];
const kinds = {};
for (let k = 0; k < NS; k++) {
  const m = meta[k];
  if (m.layer === 'hair') continue;
  const { P, I } = geomOf(k);
  if (m.layer === 'skin') {
    const vox = rasterSurface(P, I);
    for (const i of vox) skinShell[i] = k + 1;
    const outer = geomOf(k, /Skin-in/);
    if (outer.I.length) skinSoup.push({ P: outer.P, I: outer.I });
    continue;
  }
  const br = boundaryRatio(P, I);
  const forceSheet = m.layer === 'fascia' || /aponeurosis|membrane|Tentorium|Falx|Platysma|Tympanic/i.test(m.n);
  if (forceSheet || br > 0.03) {
    sheets.push({ k, vox: rasterSurface(P, I) });
    kinds[m.n] = 'sheet ' + br.toFixed(3);
  } else {
    const vox = fillClosed(P, I);
    if (vox.length === 0) { sheets.push({ k, vox: rasterSurface(P, I) }); kinds[m.n] = 'sheet(empty) ' + br.toFixed(3); }
    else { closed.push({ k, vox }); kinds[m.n] = 'closed ' + br.toFixed(3); }
  }
}
console.log('voxelized', closed.length, 'closed', sheets.length, 'sheets', (Date.now() - t0) + 'ms');
fs.writeFileSync(W + 'vox_kinds.json', JSON.stringify(kinds, null, 1));

// write sheets first (low priority), then closed by descending volume
for (const s of sheets) for (const i of s.vox) label[i] = s.k + 1;
closed.sort((a, b) => b.vox.length - a.vox.length);
for (const c of closed) for (const i of c.vox) label[i] = c.k + 1;

if (process.env.DUMP) { fs.writeFileSync(W + 'dump_label.raw', Buffer.from(label.buffer)); fs.writeFileSync(W + 'dump_skin.raw', Buffer.from(skinShell.buffer)); }
// body mask: a voxel is inside when enclosed by skin along x (both sides), z (both sides) and/or +y (2 of 3)
const outside = new Uint8Array(N);
{
  const enc = new Uint8Array(N);
  const S = (i) => skinShell[i] !== 0;
  for (let y = 0; y < NY; y++) for (let z = 0; z < NZ; z++) {
    let f = 0; for (let x = 0; x < NX; x++) { const i = vid(x, y, z); if (S(i)) f = 1; if (f) enc[i] |= 1; }
    f = 0; for (let x = NX - 1; x >= 0; x--) { const i = vid(x, y, z); if (S(i)) f = 1; if (f) enc[i] |= 2; }
  }
  for (let y = 0; y < NY; y++) for (let x = 0; x < NX; x++) {
    let f = 0; for (let z = 0; z < NZ; z++) { const i = vid(x, y, z); if (S(i)) f = 1; if (f) enc[i] |= 4; }
    f = 0; for (let z = NZ - 1; z >= 0; z--) { const i = vid(x, y, z); if (S(i)) f = 1; if (f) enc[i] |= 8; }
  }
  for (let z = 0; z < NZ; z++) for (let x = 0; x < NX; x++) {
    let f = 0; for (let y = NY - 1; y >= 0; y--) { const i = vid(x, y, z); if (S(i)) f = 1; if (f) enc[i] |= 16; }
  }
  let inside = 0;
  for (let i = 0; i < N; i++) {
    const e = enc[i];
    const v = ((e & 3) === 3 ? 1 : 0) + ((e & 12) === 12 ? 1 : 0) + ((e & 16) ? 1 : 0);
    if (v >= 2 || skinShell[i]) inside++; else if (!label[i]) outside[i] = 1;
  }
  console.log('body voxels', inside);
}
// skin label: skin shell voxels that are not inside a structure
for (let i = 0; i < N; i++) if (!label[i] && skinShell[i] && !outside[i]) label[i] = skinShell[i];
// bottom row: mark as outside (cut plane)
for (let z = 0; z < NZ; z++) for (let x = 0; x < NX; x++) outside[vid(x, 0, z)] = 1;

// intracranial space: unassigned interior voxels enclosed by cranial bones along +-x, +-z, +y
{
  const cranial = new Uint8Array(NS + 1);
  meta.forEach((m, i) => { if (/^(Frontal bone|Parietal bone|Occipital bone|Temporal bone|Sphenoid bone|Ethmoid bone|Sinus of)/.test(m.n)) cranial[i + 1] = 1; });
  const isC = (i) => { const l = label[i]; return l >= 1 && l <= NS && cranial[l]; };
  const hit = new Uint8Array(N); // bitmask of directions that hit cranial bone
  // +x / -x
  for (let y = 0; y < NY; y++) for (let z = 0; z < NZ; z++) {
    let f = 0; for (let x = NX - 1; x >= 0; x--) { const i = vid(x, y, z); if (isC(i)) f = 1; if (f) hit[i] |= 1; }
    f = 0; for (let x = 0; x < NX; x++) { const i = vid(x, y, z); if (isC(i)) f = 1; if (f) hit[i] |= 2; }
  }
  for (let y = 0; y < NY; y++) for (let x = 0; x < NX; x++) {
    let f = 0; for (let z = NZ - 1; z >= 0; z--) { const i = vid(x, y, z); if (isC(i)) f = 1; if (f) hit[i] |= 4; }
    f = 0; for (let z = 0; z < NZ; z++) { const i = vid(x, y, z); if (isC(i)) f = 1; if (f) hit[i] |= 8; }
  }
  for (let z = 0; z < NZ; z++) for (let x = 0; x < NX; x++) {
    let f = 0; for (let y = NY - 1; y >= 0; y--) { const i = vid(x, y, z); if (isC(i)) f = 1; if (f) hit[i] |= 16; }
    f = 0; for (let y = 0; y < NY; y++) { const i = vid(x, y, z); if (isC(i)) f = 1; if (f) hit[i] |= 32; }
  }
  let c = 0;
  for (let i = 0; i < N; i++) if (!label[i] && hit[i] === 63) { label[i] = L_CSF; outside[i] = 0; c++; }
  console.log('intracranial csf', c);
}

// connected components of unassigned interior voxels
const layerOf = (l) => (l >= 1 && l <= NS) ? meta[l - 1].layer : '';
const catOf = (l) => (l >= 1 && l <= NS) ? meta[l - 1].cats[0] : '';
{
  const comp = new Int32Array(N).fill(-1);
  const stack = new Int32Array(N);
  let nc = 0;
  const assign = [];
  for (let s = 0; s < N; s++) {
    if (label[s] || outside[s] || comp[s] >= 0) continue;
    let sp = 0; comp[s] = nc; stack[sp++] = s;
    const members = [];
    const nb = {};
    let touchOutside = 0;
    while (sp) {
      const i = stack[--sp]; members.push(i);
      const x = i % NX, z = ((i / NX) | 0) % NZ, y = (i / (NX * NZ)) | 0;
      const ns = [];
      if (x > 0) ns.push(i - 1); if (x < NX - 1) ns.push(i + 1);
      if (z > 0) ns.push(i - NX); if (z < NZ - 1) ns.push(i + NX);
      if (y > 0) ns.push(i - NX * NZ); if (y < NY - 1) ns.push(i + NX * NZ);
      for (const j of ns) {
        if (outside[j]) { touchOutside++; continue; }
        const l = label[j];
        if (l) { nb[l] = (nb[l] || 0) + 1; continue; }
        if (comp[j] < 0) { comp[j] = nc; stack[sp++] = j; }
      }
    }
    // classify
    let tot = 0, byCat = {}, byLayer = {}, best = 0, bestN = 0;
    for (const [l, c] of Object.entries(nb)) {
      tot += c; const cat = catOf(+l), lay = layerOf(+l);
      byCat[cat] = (byCat[cat] || 0) + c; byLayer[lay] = (byLayer[lay] || 0) + c;
      if (c > bestN) { bestN = c; best = +l; }
    }
    let L;
    const frac = (o, k) => (o[k] || 0) / Math.max(1, tot);
    // majority label of a given layer among neighbours
    const majorityOf = (lay) => { let b = 0, bn = 0; for (const [l, c] of Object.entries(nb)) if (layerOf(+l) === lay && c > bn) { bn = c; b = +l; } return b; };
    if (members.length < 40 && best) L = best;
    else if (frac(byLayer, 'skin') > 0.5) L = majorityOf('skin');
    else if (frac(byLayer, 'eye') > 0.6) { const v = meta.find(m => m.n === 'Vitreous body' && m.side === (members[0] % NX < NX / 2 ? 'right' : 'left')); L = v ? v.id + 1 : majorityOf('eye'); }
    else if (frac(byLayer, 'arteries') > 0.6) L = majorityOf('arteries');
    else if (frac(byLayer, 'veins') > 0.6) L = majorityOf('veins');
    else if (frac(byLayer, 'brain') + frac(byLayer, 'meninges') + frac(byLayer, 'spinalcord') > 0.5) L = L_CSF;
    else if (frac(byCat, 'mucosa') + frac(byCat, 'cartilage') * 0.5 > 0.45) L = L_AIR;
    else if (frac(byLayer, 'bones') + frac(byCat, 'sinus') > 0.75 && members.length > 300) L = L_SINUS;
    else L = L_FAT;
    for (const i of members) label[i] = L;
    assign.push([members.length, L - NS, Object.entries(byLayer).sort((a, b) => b[1] - a[1]).slice(0, 3).map(e => e[0] + ':' + (e[1] / Math.max(1, tot)).toFixed(2)).join(',')]);
    nc++;
  }
  assign.sort((a, b) => b[0] - a[0]);
  console.log('components', nc, assign.slice(0, 25));
}

// airway lumens: per-slice convex hull of each mucosal wall -> air (only replaces fat / unassigned)
{
  const idOf = (re) => meta.filter(m => re.test(m.n)).map(m => m.id + 1);
  const groups = [
    { ids: idOf(/^Nasopharynx$/), axis: 1 },
    { ids: idOf(/^Oropharynx$/), axis: 1 },
    { ids: idOf(/^Laryngopharynx$/), axis: 1 },
    { ids: idOf(/^Trachea$/), axis: 1 },
    { ids: idOf(/^(Cricoid cartilage)$/), axis: 1 },
    { ids: idOf(/^Mucosa of nasal cavity$/), axis: 2 },
  ];
  const hull = (pts) => {
    pts.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
    const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    const lo = [], up = [];
    for (const p of pts) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
    for (let i = pts.length - 1; i >= 0; i--) { const p = pts[i]; while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p); }
    up.pop(); lo.pop(); return lo.concat(up);
  };
  let carved = 0;
  for (const g of groups) {
    const set = new Set(g.ids);
    const a = g.axis, u = a === 0 ? 1 : 0, v = a === 2 ? 1 : 2;
    const D = [NX, NY, NZ];
    const slices = new Map();
    for (let y = 0; y < NY; y++) for (let z = 0; z < NZ; z++) for (let x = 0; x < NX; x++) {
      if (!set.has(label[vid(x, y, z)] & 0x7fff)) continue;
      const c = [x, y, z];
      let arr = slices.get(c[a]); if (!arr) { arr = []; slices.set(c[a], arr); }
      arr.push([c[u], c[v]]);
    }
    for (const [s2, pts] of slices) {
      if (pts.length < 6) continue;
      const H2 = hull(pts);
      if (H2.length < 3) continue;
      let mu = 1e9, Mu = -1, mv = 1e9, Mv = -1;
      for (const p of H2) { mu = Math.min(mu, p[0]); Mu = Math.max(Mu, p[0]); mv = Math.min(mv, p[1]); Mv = Math.max(Mv, p[1]); }
      for (let i = mu; i <= Mu; i++) for (let j = mv; j <= Mv; j++) {
        let inside = true;
        for (let k = 0; k < H2.length; k++) {
          const p = H2[k], q = H2[(k + 1) % H2.length];
          if ((q[0] - p[0]) * (j - p[1]) - (q[1] - p[1]) * (i - p[0]) < 0) { inside = false; break; }
        }
        if (!inside) continue;
        const c = [0, 0, 0]; c[a] = s2; c[u] = i; c[v] = j;
        const id = vid(c[0], c[1], c[2]);
        const l = label[id];
        if (l === L_FAT || l === 0) { label[id] = L_AIR; carved++; }
      }
    }
  }
  console.log('airway carved', carved);
}

// maxillary sinus: the BodyParts3D maxilla is solid; hollow its thick body above the tooth roots
{
  const maxIds = new Set(meta.filter(m => m.n === 'Maxilla').map(m => m.id + 1));
  let rootTop = -1e9;
  for (const m of meta) if (m.layer === 'teeth' && /^Upper/.test(m.n)) rootTop = Math.max(rootTop, m.max[1]);
  const yMin = Math.ceil((rootTop + 0.25 - ORIGIN[1]) / H);
  // distance (in voxels, chessboard-ish via repeated erosion) from non-maxilla
  const depth = new Uint8Array(N);
  for (let i = 0; i < N; i++) if (maxIds.has(label[i] & 0x7fff)) depth[i] = 255;
  for (let it = 1; it <= 6; it++) {
    const set = [];
    for (let y = 1; y < NY - 1; y++) for (let z = 1; z < NZ - 1; z++) for (let x = 1; x < NX - 1; x++) {
      const i = vid(x, y, z); if (depth[i] !== 255) continue;
      for (const d of [1, -1, NX, -NX, NX * NZ, -NX * NZ]) if (depth[i + d] < it) { set.push(i); break; }
    }
    for (const i of set) depth[i] = it;
  }
  let c = 0;
  for (let y = Math.max(1, yMin); y < NY - 1; y++) for (let z = 1; z < NZ - 1; z++) for (let x = 1; x < NX - 1; x++) {
    const i = vid(x, y, z); if (depth[i] >= 4) { label[i] = L_SINUS; c++; }
  }
  console.log('maxillary sinus voxels', c, 'rootTop', rootTop);
}

// meninges "containers": dura voxels deep inside -> CSF
{
  const isDura = (l) => l >= 1 && l <= NS && meta[l - 1].layer === 'meninges';
  const conv = [];
  for (let y = 1; y < NY - 1; y++) for (let z = 1; z < NZ - 1; z++) for (let x = 1; x < NX - 1; x++) {
    const i = vid(x, y, z); const l = label[i]; if (!isDura(l)) continue;
    let deep = true;
    for (const d of [1, -1, NX, -NX, NX * NZ, -NX * NZ]) { const m = label[i + d]; if (m !== l && m !== L_CSF) { deep = false; break; } }
    if (deep) conv.push(i);
  }
  // keep a 1-voxel membrane: only convert voxels whose neighbours are all dura/csf
  for (const i of conv) label[i] = L_CSF;
  console.log('dura->csf', conv.length);
}

// bone cortex flag (bit 15): bone voxels within 1 voxel (skull: 2) of non-bone
{
  const isBone = (l) => { l &= 0x7fff; return l >= 1 && l <= NS && (meta[l - 1].layer === 'bones' || meta[l - 1].layer === 'teeth'); };
  const isSkull = (l) => l >= 1 && l <= NS && /Parietal|Frontal bone|Occipital bone|Temporal bone|Sphenoid/.test(meta[l - 1].n);
  const flag = new Uint8Array(N);
  for (let y = 1; y < NY - 1; y++) for (let z = 1; z < NZ - 1; z++) for (let x = 1; x < NX - 1; x++) {
    const i = vid(x, y, z); const l = label[i]; if (!isBone(l)) continue;
    for (const d of [1, -1, NX, -NX, NX * NZ, -NX * NZ]) if (!isBone(label[i + d])) { flag[i] = 1; break; }
  }
  // second ring for skull bones
  for (let y = 1; y < NY - 1; y++) for (let z = 1; z < NZ - 1; z++) for (let x = 1; x < NX - 1; x++) {
    const i = vid(x, y, z); const l = label[i]; if (flag[i] || !isSkull(l)) continue;
    for (const d of [1, -1, NX, -NX, NX * NZ, -NX * NZ]) if (flag[i + d] === 1) { flag[i] = 2; break; }
  }
  let c = 0;
  for (let i = 0; i < N; i++) if (flag[i]) { label[i] |= 0x8000; c++; }
  console.log('cortex voxels', c);
}

const raw = Buffer.from(label.buffer);
const gz = zlib.gzipSync(raw, { level: 9 });
fs.writeFileSync(OUT + 'volume.bin', gz);
fs.writeFileSync(OUT + 'volume.json', JSON.stringify({ nx: NX, ny: NY, nz: NZ, h: H, origin: ORIGIN, order: 'x,z,y', special: { fat: L_FAT, csf: L_CSF, air: L_AIR, sinus: L_SINUS, skin: L_SKIN_GENERIC }, cortexBit: 0x8000 }));
console.log('volume raw', raw.length, 'gz', gz.length, 'time', (Date.now() - t0) + 'ms');
