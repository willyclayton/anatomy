// Shared data loading: structure metadata, descriptions, compact mesh pack, label volume.

export const LAYERS = [
  { id: 'skin', name: 'Skin', color: '#d9a184' },
  { id: 'hair', name: 'Hair', color: '#3b2a1e' },
  { id: 'fascia', name: 'Fasciae & aponeuroses', color: '#cfc8bb' },
  { id: 'muscles', name: 'Muscles', color: '#b0453d' },
  { id: 'arteries', name: 'Arteries', color: '#d8352d' },
  { id: 'veins', name: 'Veins & dural sinuses', color: '#3f66cc' },
  { id: 'nerves', name: 'Nerves', color: '#e9c64a' },
  { id: 'glands', name: 'Glands', color: '#d9ae63' },
  { id: 'lymph', name: 'Lymph nodes', color: '#7dae4e' },
  { id: 'viscera', name: 'Pharynx, tongue & airway', color: '#d97f86' },
  { id: 'eye', name: 'Eye & lacrimal', color: '#e9eef3' },
  { id: 'ear', name: 'Ear', color: '#c9b98e' },
  { id: 'bones', name: 'Bones', color: '#e3d8bf' },
  { id: 'teeth', name: 'Teeth', color: '#f6f3ea' },
  { id: 'cartilage', name: 'Cartilages', color: '#a9cbd8' },
  { id: 'joints', name: 'Joints & ligaments', color: '#bdb6a2' },
  { id: 'meninges', name: 'Meninges', color: '#bba58a' },
  { id: 'brain', name: 'Brain', color: '#d9aa9c' },
  { id: 'spinalcord', name: 'Spinal cord', color: '#efe6d6' },
];
export const LAYER = Object.fromEntries(LAYERS.map(l => [l.id, l]));
// Data locations. A host that cannot serve binary files can point these at base64 text copies.
const DATA = Object.assign({ mesh: 'data/headneck.bin', volume: 'data/volume.bin' }, globalThis.HNA_DATA || {});

let metaPromise = null;
export function loadMeta() {
  if (!metaPromise) metaPromise = Promise.all([
    fetch('data/structures.json').then(r => { if (!r.ok) throw new Error('structures.json ' + r.status); return r.json(); }),
    fetch('data/descriptions.json').then(r => r.ok ? r.json() : {}).catch(() => ({})),
  ]).then(([m, d]) => {
    const list = m.s.map((s, id) => ({
      id, name: s.n, side: s.s, layer: s.l, cats: s.c, group: m.groups[s.g] || [], anchor: s.a,
      min: s.b.slice(0, 3), max: s.b.slice(3, 6),
      label: s.n + (s.s ? (s.s === 'L' ? ' (left)' : ' (right)') : ''),
    }));
    return { list, desc: d };
  });
  return metaPromise;
}

async function fetchBytes(url, onProgress) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(url + ' returned ' + res.status);
  const total = +res.headers.get('content-length') || 0;
  let buf;
  if (res.body && total && onProgress) {
    const reader = res.body.getReader();
    const chunks = []; let got = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value); got += value.length; onProgress(Math.min(1, got / total));
    }
    buf = new Uint8Array(got); let o = 0; for (const c of chunks) { buf.set(c, o); o += c.length; }
  } else {
    buf = new Uint8Array(await res.arrayBuffer());
  }
  if (/\.txt$/.test(url)) buf = fromBase64(new TextDecoder().decode(buf).trim());
  // gzip magic: decompress in the browser (no WASM needed)
  if (buf[0] === 0x1f && buf[1] === 0x8b) {
    const ds = new DecompressionStream('gzip');
    const stream = new Blob([buf]).stream().pipeThrough(ds);
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }
  return buf;
}

function fromBase64(str) {
  if (Uint8Array.fromBase64) return Uint8Array.fromBase64(str);
  const bin = atob(str), out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

// Mesh pack: see tools/build_bin.mjs for the format.
export async function loadMeshes(onProgress) {
  const bytes = await fetchBytes(DATA.mesh, onProgress);
  const ab = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  const u32 = new Uint32Array(ab, 0, 2);
  if (u32[0] !== 0x31414e48) throw new Error('Unexpected mesh pack format');
  const hlen = u32[1];
  const header = JSON.parse(new TextDecoder().decode(new Uint8Array(ab, 8, hlen)));
  let off = 8 + hlen; off += (4 - off % 4) % 4;
  const out = [];
  for (let k = 0; k < header.s.length; k++) {
    const h = header.s[k];
    const D = new Int16Array(ab, off, h.nv * 3);
    off += h.nv * 6; off += (4 - off % 4) % 4;
    const pos = new Float32Array(h.nv * 3);
    let x = 0, y = 0, z = 0;
    for (let i = 0; i < h.nv; i++) {
      x += D[i * 3]; y += D[i * 3 + 1]; z += D[i * 3 + 2];
      pos[i * 3] = x * 0.002; pos[i * 3 + 1] = y * 0.002; pos[i * 3 + 2] = z * 0.002;
    }
    const total = h.n.reduce((a, b) => a + b, 0);
    const idx = h.nv > 65535 ? new Uint32Array(total) : new Uint16Array(total);
    const groups = [];
    let o2 = 0;
    for (const n of h.n) {
      const E = h.w ? new Uint32Array(ab, off, n) : new Uint16Array(ab, off, n);
      off += n * (h.w ? 4 : 2); off += (4 - off % 4) % 4;
      let hw = 0;
      for (let i = 0; i < n; i++) { const c = E[i]; idx[o2 + i] = hw - c; if (c === 0) hw++; }
      groups.push({ start: o2, count: n });
      o2 += n;
    }
    out.push({ pos, idx, groups });
  }
  return out;
}

export async function loadVolume(onProgress) {
  const [info, bytes] = await Promise.all([
    fetch('data/volume.json').then(r => r.json()),
    fetchBytes(DATA.volume, onProgress),
  ]);
  const data = new Uint16Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 2);
  return { ...info, data };
}

export function descriptionHTML(text) {
  if (!text) return '';
  const esc = (s) => s.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
  const out = [];
  for (const line of text.split('\n')) {
    if (line.startsWith('## ')) out.push('<h4>' + esc(line.slice(3)) + '</h4>');
    else out.push('<p>' + esc(line) + '</p>');
  }
  return out.join('');
}
