// Procedural histology-style textures for the 3D tissue blocks (skin, scalp, tooth).
import * as THREE from 'three';

export function hash2(x, y) { let h = (x * 374761393 + y * 668265263) | 0; h = (h ^ (h >>> 13)) * 1274126177 | 0; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
export function vnoise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const s = t => t * t * (3 - 2 * t), u = s(xf), v = s(yf);
  const a = hash2(xi, yi), b = hash2(xi + 1, yi), c = hash2(xi, yi + 1), d = hash2(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export function fbm(x, y) { return vnoise(x, y) * .55 + vnoise(x * 2.1 + 5, y * 2.1) * .3 + vnoise(x * 4.3, y * 4.3 + 9) * .15; }
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const clamp01 = (t) => Math.max(0, Math.min(1, t));

function voronoi(seeds, cell) {
  const grid = new Map();
  for (const sd of seeds) { const k = Math.floor(sd[0] / cell) + ',' + Math.floor(sd[1] / cell); (grid.get(k) || grid.set(k, []).get(k)).push(sd); }
  return (x, y) => {
    const gx = Math.floor(x / cell), gy = Math.floor(y / cell);
    let d1 = 1e9, d2 = 1e9;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const arr = grid.get((gx + i) + ',' + (gy + j)); if (!arr) continue;
      for (const sd of arr) { const d = (sd[0] - x) ** 2 + (sd[1] - y) ** 2; if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d; }
    }
    return Math.sqrt(d2) - Math.sqrt(d1);
  };
}
function rng(seed) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }

const cache = new Map();
// paint(w,h,fn(x,y)->[r,g,b]) -> CanvasTexture (sRGB, repeat-wrapped)
function paint(key, w, h, fn, opts = {}) {
  if (cache.has(key)) return cache.get(key);
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(w, h), d = img.data;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const col = fn(x, y); const o = (y * w + x) * 4;
    d[o] = col[0]; d[o + 1] = col[1]; d[o + 2] = col[2]; d[o + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  if (opts.post) opts.post(ctx, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  cache.set(key, t);
  return t;
}

// Epidermis profile: v=0 (bottom row) basale ... v=1 (top row) corneum
export const texEpidermis = () => paint('epi', 1024, 160, (x, y) => {
  const t = 1 - y / 159; // 1 at top
  if (t > .86) { const fl = Math.sin(y * 1.6 + vnoise(x / 9, y) * 4) * .5 + .5; return mix([214, 186, 160], [240, 224, 204], fl); }
  if (t > .76) { const gr = vnoise(x / 1.3, y / 1.3) > .7 ? .55 : 1; const c = mix([190, 132, 146], [206, 150, 162], vnoise(x / 4, y / 4)); return [c[0] * gr, c[1] * gr, c[2] * gr]; }
  if (t < .14) { const cell = Math.sin(x * 1.1) * .5 + .5; const mel = vnoise(x / 26, 1) > .7 ? .6 : 1; const c = mix([122, 78, 112], [166, 114, 146], cell); return [c[0] * mel, c[1] * mel, c[2] * mel]; }
  const cs = 9, cx = Math.round(x / cs) * cs + (Math.round(y / cs) % 2) * cs / 2, cy = Math.round(y / cs) * cs;
  const r = Math.hypot(x - cx, y - cy);
  if (r < 2.2) return [104, 66, 116];
  const edge = Math.abs(((x + (Math.round(y / cs) % 2) * cs / 2) % cs) - cs / 2) > cs / 2 - .8 || Math.abs((y % cs) - cs / 2) > cs / 2 - .8;
  const c = mix([210, 164, 188], [232, 196, 212], vnoise(x / 5, y / 5));
  return edge ? [c[0] * .86, c[1] * .84, c[2] * .88] : c;
});
export const texPapillary = () => paint('pap', 512, 256, (x, y) => {
  const f = fbm(x / 9, y / 9), cap = vnoise(x / 3, y / 3) > .9;
  const c = mix([238, 196, 192], [250, 220, 214], f);
  return cap ? [196, 70, 70] : c;
});
export const texReticular = () => paint('ret', 1024, 512, (x, y) => {
  const f = Math.sin((x + 26 * fbm(x / 50, y / 40)) / 6 + y / 11) * .5 + .5;
  const g = fbm(x / 16, y / 7);
  const c = mix([206, 138, 140], [238, 192, 188], f * .45 + g * .55);
  return c;
});
let fatVor = null;
export const texFat = () => paint('fat', 1024, 1024, (x, y) => {
  if (!fatVor) { const R = rng(5), s = []; for (let i = 0; i < 1500; i++) s.push([R() * 1024, R() * 1024]); fatVor = voronoi(s, 48); }
  const e = fatVor(x, y);
  if (e < 1.8) return [232, 214, 186];
  const lob = fbm(x / 70, y / 70);
  if (lob > .7 && e < 3.6) return [222, 200, 172];
  const c = mix([248, 222, 138], [230, 190, 92], fbm(x / 20, y / 20) * .7 + (e < 5 ? .25 : 0));
  // glossy lipid highlight inside each adipocyte
  const hl = clamp01((e - 6) / 10) * .08;
  return [Math.min(255, c[0] * (1 + hl)), Math.min(255, c[1] * (1 + hl)), Math.min(255, c[2] * (1 + hl))];
});
export const texMuscle = () => paint('mus', 1024, 512, (x, y) => {
  // longitudinal fibres with perimysium between fascicles
  const fasc = Math.abs(Math.sin((y + 14 * fbm(x / 140, y / 60)) / 11));
  const fib = Math.sin(y * 1.7 + vnoise(x / 30, y / 2) * 2) * .5 + .5;
  const c = mix([118, 30, 26], [162, 54, 46], fib * .6 + fbm(x / 40, y / 8) * .4);
  if (fasc < .06) return [196, 150, 140];
  return c;
});
export const texFascia = () => paint('fas', 512, 256, (x, y) => { const f = Math.sin(x / 2.4 + y * .25 + vnoise(x / 40, y / 10) * 3) * .5 + .5; return mix([224, 222, 214], [250, 249, 244], f); });
export const texSkinSurface = () => paint('skin', 1024, 1024, (x, y) => {
  const n = fbm(x / 26, y / 26), pore = vnoise(x / 4.2, y / 4.2) > .85 ? .8 : 1;
  const furrow = Math.abs(Math.sin((x * .7 + y * .45) / 18 + vnoise(x / 80, y / 80) * 4)) < .05 ? .86 : 1;
  const c = mix([226, 178, 152], [208, 150, 124], n);
  const k = pore * furrow;
  return [c[0] * k, c[1] * k, c[2] * k];
});
export const texDermisTop = () => paint('dtop', 512, 512, (x, y) => {
  const p = Math.sin(x / 9) * Math.sin(y / 9);
  const c = mix([232, 170, 168], [250, 214, 206], p * .5 + .5);
  return vnoise(x / 3, y / 3) > .9 ? [190, 70, 74] : c;
});
// bone
export const texCompact = () => paint('cmp', 1024, 256, (x, y) => { const l = Math.sin(y / 3 + fbm(x / 60, y / 20) * 5) * .5 + .5; return mix([226, 214, 186], [246, 238, 216], l * .5 + fbm(x / 12, y / 4) * .5); });
export const texDiploe = () => paint('dip', 1024, 512, (x, y) => {
  const t = Math.abs(fbm(x / 22, y / 22) - .5) * 2, t2 = Math.abs(vnoise(x / 9 + 9, y / 9) - .5) * 2;
  if (t < .2 || t2 < .1) return mix([222, 208, 176], [244, 236, 212], vnoise(x / 3, y / 3));
  return mix([140, 44, 40], [190, 98, 74], vnoise(x / 6, y / 6));
});
export const texDura = () => paint('dur', 512, 128, (x, y) => mix([206, 190, 160], [230, 218, 192], (Math.sin(x / 3 + y * .2) * .5 + .5) * .5 + fbm(x / 10, y / 4) * .5));
export const texGalea = () => paint('gal', 512, 128, (x, y) => mix([230, 230, 224], [252, 252, 248], Math.sin(x / 2 + y * .3) * .5 + .5));
export const texLoose = () => paint('loo', 512, 256, (x, y) => fbm(x / 8, y / 8) > .6 ? [232, 214, 210] : [70, 50, 54]);
export const texScalpC = () => paint('scc', 1024, 256, (x, y) => {
  const s = Math.abs(Math.sin(x / 34 + vnoise(x / 40, y / 30) * 2.2));
  if (s < .09) return [236, 226, 214];
  return mix([246, 220, 140], [230, 193, 100], fbm(x / 16, y / 14));
});
export const texCortex = () => paint('ctx', 512, 512, (x, y) => {
  const c = mix([196, 152, 142], [176, 130, 122], fbm(x / 7, y / 7));
  return hash2(x >> 1, y >> 1) > .94 ? [c[0] * .82, c[1] * .82, c[2] * .82] : c;
});
export const texWhite = () => paint('wm', 512, 512, (x, y) => mix([236, 228, 214], [248, 242, 232], fbm(x / 14, y / 34)));
// tooth
export const texTrabecular = () => paint('trb', 1024, 1024, (x, y) => {
  const t = Math.abs(fbm(x / 26, y / 26) - .5) * 2, t2 = Math.abs(vnoise(x / 11 + 9, y / 11) - .5) * 2;
  if (t < .2 || t2 < .1) return mix([224, 210, 180], [246, 238, 216], vnoise(x / 3, y / 3));
  return mix([150, 58, 52], [196, 112, 86], vnoise(x / 7, y / 7));
});
// pre-built bump-friendly greyscale noise for any surface
export const texNoise = () => paint('noise', 512, 512, (x, y) => { const v = fbm(x / 10, y / 10) * 255; return [v, v, v]; });
