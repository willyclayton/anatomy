// Build a compressed GLB + metadata JSON from the extraction cache.
import fs from 'fs';
import { Document, NodeIO } from '@gltf-transform/core';
import { EXTMeshoptCompression, KHRMeshQuantization } from '@gltf-transform/extensions';
import { quantize, reorder } from '@gltf-transform/functions';
import { MeshoptEncoder } from 'meshoptimizer';

await MeshoptEncoder.ready;
const W = '../build/work/';
const OUT = process.argv[2] || '../build/out/';
fs.mkdirSync(OUT, { recursive: true });
const index = JSON.parse(fs.readFileSync(W + 'cache.json'));
const bin = fs.readFileSync(W + 'cache.bin');
const f32 = (off, n) => new Float32Array(bin.buffer, bin.byteOffset + off, n);
const u32 = (off, n) => new Uint32Array(bin.buffer, bin.byteOffset + off, n);

export const ORIGIN = [0, 153, 0];

const EXCLUDE = /Radial nerve|Median nerve|Ulnar nerve|Axillary|Musculocutaneous|subscapular|Subscapular|Circumflex|circumflex|Thoraco-acromial|humeral|Cephalic|Basilic|Brachial vein|Lateral pectoral|Medial pectoral|Medial cutaneous|Thoracodorsal|Long thoracic|Lateral cord|Medial cord|Posterior cord|Pleura|Vertebra T[3-9]|Intervertebral disc T[3-9]|Nucleus pulposus T[3-9]|lung|Superior lobar|Lateral thoracic|Deltoid|deltoid|Serratus anterior|Pectoralis|Subclavius|Latissimus|Teres|Supraspinatus|Infraspinatus|Rhomboid|Intercostal|intercostal muscle|Internal thoracic vein|Coracoid|Acromi|Glenohumeral|Humerus|Supreme intercostal|Second posterior intercostal|First posterior intercostal|Acromioclavicular|Coracoclavicular|Costoclavicular|Coraco|Trapezoid ligament|Conoid|antebrachial cutaneous|brachial cutaneous|Third rib|Fourth rib|Fifth rib|Sixth rib|Seventh rib|Eighth rib/;

function cleanName(n) {
  let side = '';
  let m = n.match(/^(.*?)\.+([lr])$/);
  if (m) { n = m[1]; side = m[2] === 'l' ? 'left' : 'right'; }
  n = n.replace(/^\s+|\s+$/g, '').replace(/^\((.*)\)$/, '$1').replace(/\*+/g, '').replace(/\s{2,}/g, ' ');
  n = n.replace(/^Lat_Fis-ant-Horizont$/, 'Anterior horizontal ramus of lateral sulcus')
    .replace(/^Lat_Fis-ant-Vertical$/, 'Anterior vertical ramus of lateral sulcus')
    .replace(/^Lat_Fis-post$/, 'Posterior ramus of lateral sulcus');
  n = n.charAt(0).toUpperCase() + n.slice(1);
  return { base: n, side };
}

function layerOf(r) {
  const { name: n, path: p, sys: s } = r;
  if (s === 'Regions of human body') return /Hairs|Eyelash|eyebrow/i.test(n) ? 'hair' : 'skin';
  if (s === 'SkeletalSystem') {
    if (/Teeth\.g/.test(p)) return 'teeth';
    if (/Laryngeal cartilages|Nasal cartilages/.test(p)) return 'cartilage';
    return 'bones';
  }
  if (s === 'MuscularSystem') return /Fasciae|aponeurosis|fascia/i.test(p + n) ? 'fascia' : 'muscles';
  if (s === 'CardioVascular') return /Arterial/.test(p) ? 'arteries' : 'veins';
  if (s === 'Joints') return 'joints';
  if (s === 'LymphoidOrgans') return 'lymph';
  if (s === 'VisceralSystem') return /Gland|gland|duct|hypophysis/i.test(p + n) ? 'glands' : 'viscera';
  if (s === 'NervousSystem') {
    if (/Choroid plexus/.test(n)) return 'brain';
    if (/Meninges|Falx|Tentorium|Spinal dura|dura|Arachnoid|Pia/i.test(p + n)) return 'meninges';
    if (/Sense organs\.g\/Eye/.test(p)) return /Lacrimal gland/.test(n) ? 'glands' : 'eye';
    if (/Sense organs\.g\/Ear/.test(p)) return 'ear';
    if (/Spinal cord/.test(p)) return 'spinalcord';
    if (/Central nervous system/.test(p)) return 'brain';
    return 'nerves';
  }
  return 'other';
}

function catOf(r, mat, layer) {
  const n = r.name;
  switch (layer) {
    case 'skin': return 'skin';
    case 'hair': return 'hair';
    case 'teeth': return /roots/.test(mat) ? 'root' : /Dentine/.test(mat) ? 'dentin' : 'enamel';
    case 'cartilage': return 'cartilage';
    case 'bones':
      if (/Cartilage/.test(mat)) return 'cartilage';
      if (/Suture/.test(mat)) return 'suture';
      if (/cells of ethmoid|Sinus of/.test(n)) return 'sinus';
      return 'bone';
    case 'muscles': return /Tendon|Ligament/.test(mat) ? 'tendon' : /Cartilage/.test(mat) ? 'cartilage' : 'muscle';
    case 'fascia': return /aponeurosis/i.test(n) ? 'tendon' : 'fascia';
    case 'arteries': return 'artery';
    case 'veins': return 'vein';
    case 'joints': return /Cartilage/.test(mat) ? 'disc' : 'ligament';
    case 'lymph': return 'lymph';
    case 'glands': return 'gland';
    case 'viscera':
      if (/Cartilage/.test(mat)) return 'cartilage';
      if (/Tongue/.test(n)) return 'tongue';
      if (/Gingiva/.test(n)) return 'gingiva';
      if (/Trachea/.test(n)) return 'cartilage';
      return 'mucosa';
    case 'meninges': return 'dura';
    case 'eye':
      if (/Cornea|Lens|Vitreous|chamber/.test(n)) return 'clear';
      if (/Iris/.test(n)) return 'iris';
      if (/Retina/.test(n)) return 'retina';
      if (/Mucosa/.test(mat)) return 'mucosa';
      if (/Zonular|ligament/i.test(n)) return 'ligament';
      return 'sclera';
    case 'ear': return /Bone/.test(mat) ? 'bone' : /membrane/i.test(n) ? 'ligament' : /tube/i.test(n) ? 'cartilage' : 'bone';
    case 'spinalcord': return /Grey|Gray/i.test(r.path + n) ? 'graymatter' : 'whitematter';
    case 'brain':
      if (/LCR/.test(mat) || /ventricle|Aqueduct|Central canal/i.test(n)) return 'csf';
      if (/White matter|Nerve/.test(mat)) return 'whitematter';
      if (/Nucleus/.test(mat)) return 'nucleus';
      if (/Artery/.test(mat)) return 'choroid';
      if (/Cerebellum/.test(mat)) return 'cerebellum';
      if (/Brainstem/.test(r.path)) return 'brainstem';
      return 'cortex';
    case 'nerves': return /Ganglia|ganglion/i.test(r.path + n) ? 'ganglion' : 'nerve';
  }
  return 'other';
}

const doc = new Document();
const buffer = doc.createBuffer();
const scene = doc.createScene('HeadNeck');
const matCache = new Map();
const getMat = (cat) => {
  if (!matCache.has(cat)) matCache.set(cat, doc.createMaterial(cat).setBaseColorFactor([0.8, 0.8, 0.8, 1]));
  return matCache.get(cat);
};

const meta = [];
const geomChunks = []; let geomOff = 0; const geomIdx = [];
const gpush = (t) => { const b = Buffer.from(t.buffer, t.byteOffset, t.byteLength); const o = geomOff; geomChunks.push(b); geomOff += b.length; return o; };
let tris = 0;
const stats = {};
for (const r of index) {
  const layer = layerOf(r);
  if (layer !== 'skin' && (EXCLUDE.test(r.name) || EXCLUDE.test(r.path.split('/').pop() || ''))) continue;
  if (layer === 'skin' && /Region of arm|Anterior region of arm|Posterior region of arm|Cubital|forearm|hand|Breast|Mammary|Nipple|Areola/i.test(r.name)) continue;
  const P = f32(r.pos, r.nv * 3).slice();
  for (let i = 0; i < r.nv; i++) { P[i * 3] -= ORIGIN[0]; P[i * 3 + 1] -= ORIGIN[1]; P[i * 3 + 2] -= ORIGIN[2]; }
  const id = meta.length;
  const { base, side } = cleanName(r.name);
  const mesh = doc.createMesh('s' + id);
  const posAcc = doc.createAccessor().setType('VEC3').setArray(P).setBuffer(buffer);
  const cats = [];
  const gi = { pos: gpush(P), nv: r.nv, mats: [] }; geomIdx.push(gi);
  for (const m of r.mats) {
    const I = u32(m.off, m.n).slice();
    gi.mats.push({ off: gpush(I), n: m.n });
    const cat = catOf(r, m.mat, layer);
    cats.push(cat);
    const prim = doc.createPrimitive()
      .setAttribute('POSITION', posAcc)
      .setIndices(doc.createAccessor().setType('SCALAR').setArray(I).setBuffer(buffer))
      .setMaterial(getMat(cat));
    mesh.addPrimitive(prim);
    tris += m.n / 3;
  }
  const node = doc.createNode('s' + id).setMesh(mesh);
  scene.addChild(node);
  // bbox, centroid & anchor (surface vertex closest to vertex centroid)
  let cx = 0, cy = 0, cz = 0, mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
  for (let i = 0; i < r.nv; i++) {
    const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2];
    cx += x; cy += y; cz += z;
    if (x < mn[0]) mn[0] = x; if (y < mn[1]) mn[1] = y; if (z < mn[2]) mn[2] = z;
    if (x > mx[0]) mx[0] = x; if (y > mx[1]) mx[1] = y; if (z > mx[2]) mx[2] = z;
  }
  cx /= r.nv; cy /= r.nv; cz /= r.nv;
  let best = 0, bd = 1e18;
  for (let i = 0; i < r.nv; i++) {
    const d = (P[i * 3] - cx) ** 2 + (P[i * 3 + 1] - cy) ** 2 + (P[i * 3 + 2] - cz) ** 2;
    if (d < bd) { bd = d; best = i; }
  }
  const r2 = (x) => Math.round(x * 100) / 100;
  const group = r.path.split('/').map(s => s.replace(/\.g$/, '')).filter(s => s && !/^(Head|Neck)$/.test(s));
  meta.push({
    id, n: base, side, layer, cats: [...new Set(cats)], primCats: cats, pm: r.mats.map(m => m.mat), src: r.name, group,
    a: [r2(P[best * 3]), r2(P[best * 3 + 1]), r2(P[best * 3 + 2])],
    min: mn.map(r2), max: mx.map(r2)
  });
  stats[layer] = (stats[layer] || 0) + 1;
}
console.log('structures', meta.length, 'tris', tris, stats);

await doc.transform(
  reorder({ encoder: MeshoptEncoder, target: 'size' }),
  quantize({ quantizePosition: 14 }),
);
doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
const io = new NodeIO().registerExtensions([EXTMeshoptCompression, KHRMeshQuantization]).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
const glb = await io.writeBinary(doc);
fs.writeFileSync(OUT + 'headneck.glb', glb);
fs.writeFileSync(OUT + 'structures.json', JSON.stringify(meta));
fs.writeFileSync(W + 'geom.bin', Buffer.concat(geomChunks));
fs.writeFileSync(W + 'geom.json', JSON.stringify(geomIdx));
console.log('glb bytes', glb.length);
