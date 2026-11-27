// Procedurally painted histology-style plates with numbered leader labels:
// skin layers, scalp-to-cortex layers, dental chart and a molar section.

// ---------- small drawing toolkit ----------
function rng(seed) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }
function hash2(x, y) { let h = (x * 374761393 + y * 668265263) | 0; h = (h ^ (h >>> 13)) * 1274126177 | 0; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
function vnoise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const s = t => t * t * (3 - 2 * t), u = s(xf), v = s(yf);
  const a = hash2(xi, yi), b = hash2(xi + 1, yi), c = hash2(xi, yi + 1), d = hash2(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function fbm(x, y) { return vnoise(x, y) * .55 + vnoise(x * 2.1 + 5, y * 2.1) * .3 + vnoise(x * 4.3, y * 4.3 + 9) * .15; }
const TAU = Math.PI * 2;

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  c.width = w * dpr; c.height = h * dpr;
  c.style.width = '100%'; c.style.height = 'auto'; c.style.display = 'block';
  const ctx = c.getContext('2d'); ctx.scale(dpr, dpr);
  return { c, ctx };
}
// fill a region (path function) with a per-pixel shader computed into ImageData, composited through a clip
const offCanvas = document.createElement('canvas');
function shade(ctx, W, H, pathFn, fn, step = 1, y0 = 0, y1 = H) {
  y0 = Math.max(0, Math.floor(y0)); y1 = Math.min(H, Math.ceil(y1));
  const h = y1 - y0; if (h <= 0) return;
  offCanvas.width = W; offCanvas.height = h;
  const oc = offCanvas.getContext('2d');
  const img = oc.createImageData(W, h), d = img.data;
  for (let y = 0; y < h; y += step) for (let x = 0; x < W; x += step) {
    const c = fn(x, y + y0); if (!c) continue;
    for (let yy = y; yy < Math.min(h, y + step); yy++) for (let xx = x; xx < Math.min(W, x + step); xx++) {
      const o = (yy * W + xx) * 4; d[o] = c[0]; d[o + 1] = c[1]; d[o + 2] = c[2]; d[o + 3] = 255;
    }
  }
  oc.putImageData(img, 0, 0);
  ctx.save(); ctx.beginPath(); pathFn(ctx); ctx.clip();
  ctx.imageSmoothingEnabled = true; ctx.drawImage(offCanvas, 0, y0, W, h);
  ctx.restore();
}
const rgb = (r, g, b) => [r, g, b];
// bucketed Voronoi: returns distance difference between nearest and second-nearest seed
function voronoi(seeds, cell = 40) {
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
function mix(c1, c2, t) { return [c1[0] + (c2[0] - c1[0]) * t, c1[1] + (c2[1] - c1[1]) * t, c1[2] + (c2[2] - c1[2]) * t]; }
function tube(ctx, pts, width, color, edge) {
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.beginPath(); pts.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]));
  if (edge) { ctx.strokeStyle = edge; ctx.lineWidth = width + 2; ctx.stroke(); }
  ctx.strokeStyle = color; ctx.lineWidth = width; ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,.28)'; ctx.lineWidth = Math.max(1, width * .25);
  ctx.beginPath(); pts.forEach((p, i) => i ? ctx.lineTo(p[0] - width * .18, p[1] - width * .18) : ctx.moveTo(p[0] - width * .18, p[1] - width * .18)); ctx.stroke();
}
function curve(fn, t0, t1, n = 60) { const out = []; for (let i = 0; i <= n; i++) out.push(fn(t0 + (t1 - t0) * i / n)); return out; }

// labels: numbered callouts in an SVG overlay with the same coordinate system as the canvas
const GUT = 360; // label gutter on each side of the painting (viewBox units)
function figure(container, W, H, caption) {
  const fig = document.createElement('div'); fig.className = 'plate-fig scroll-x';
  const { c, ctx } = makeCanvas(W, H);
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', `${-GUT} 0 ${W + GUT * 2} ${H}`);
  svg.setAttribute('role', 'img');
  const img = document.createElementNS(NS, 'image');
  img.setAttribute('x', 0); img.setAttribute('y', 0); img.setAttribute('width', W); img.setAttribute('height', H);
  svg.append(img);
  fig.append(svg);
  if (caption) { const cap = document.createElement('span'); cap.className = 'fig-cap'; cap.textContent = caption; fig.append(cap); svg.setAttribute('aria-label', caption); }
  container.append(fig);
  return { fig, ctx, svg, W, H, commit: () => img.setAttribute('href', c.toDataURL('image/jpeg', 0.9)) };
}
function callouts(F, items, legendEl) {
  const NS = 'http://www.w3.org/2000/svg';
  const { svg } = F;
  const groups = [];
  // collision-free vertical layout per side, starting from each anchor's height
  const GAP = 27;
  const ys = new Array(items.length);
  for (const side of [false, true]) {
    const idx = items.map((it, i) => i).filter(i => (items[i].label[0] > F.W / 2) === side).sort((a, b) => items[a].at[1] - items[b].at[1]);
    let prev = -1e9;
    for (const i of idx) { const y = Math.max(16, Math.max(items[i].at[1], prev + GAP)); ys[i] = y; prev = y; }
    if (idx.length && ys[idx[idx.length - 1]] > F.H - 14) {
      ys[idx[idx.length - 1]] = F.H - 14;
      for (let k = idx.length - 2; k >= 0; k--) ys[idx[k]] = Math.min(ys[idx[k]], ys[idx[k + 1]] - GAP);
    }
  }
  items.forEach((it, i) => {
    const g = document.createElementNS(NS, 'g'); g.setAttribute('class', 'fig-label'); g.dataset.i = i;
    const [ax, ay] = it.at, ly = ys[i];
    const right = it.label[0] > F.W / 2;
    const lx = right ? F.W + 14 : -14;
    const pl = document.createElementNS(NS, 'polyline');
    const ex = right ? lx - 6 : lx + 6;
    pl.setAttribute('points', `${ax},${ay} ${ex},${ly} ${right ? lx - 2 : lx + 2},${ly}`);
    const dot = document.createElementNS(NS, 'circle'); dot.setAttribute('cx', ax); dot.setAttribute('cy', ay); dot.setAttribute('r', 3.6);
    const num = document.createElementNS(NS, 'text'); num.setAttribute('class', 'num');
    num.setAttribute('x', lx); num.setAttribute('y', ly + 6); num.setAttribute('text-anchor', right ? 'start' : 'end');
    num.textContent = (i + 1) + '';
    const t = document.createElementNS(NS, 'text');
    t.setAttribute('x', right ? lx + 24 + (i + 1 > 9 ? 9 : 0) : lx - 24 - (i + 1 > 9 ? 9 : 0)); t.setAttribute('y', ly + 6.5);
    t.setAttribute('text-anchor', right ? 'start' : 'end'); t.textContent = it.short || it.name;
    g.append(pl, dot, num, t); svg.append(g); groups.push(g);
  });
  const ol = document.createElement('ol');
  items.forEach((it, i) => {
    const li = document.createElement('li'); li.dataset.i = i;
    li.innerHTML = `<span class="num">${i + 1}</span><div><b>${it.name}</b><span>${it.desc}</span>${it.note ? `<span class="sub"><em>${it.note}</em></span>` : ''}</div>`;
    ol.append(li);
  });
  legendEl.append(ol);
  const set = (i, on) => { groups[i]?.classList.toggle('on', on); ol.children[i]?.classList.toggle('on', on); };
  groups.forEach((g, i) => { g.addEventListener('mouseenter', () => set(i, true)); g.addEventListener('mouseleave', () => set(i, false)); g.addEventListener('click', () => { ol.children[i].scrollIntoView({ block: 'nearest', behavior: 'smooth' }); set(i, true); setTimeout(() => set(i, false), 1600); }); });
  [...ol.children].forEach((li, i) => { li.addEventListener('mouseenter', () => set(i, true)); li.addEventListener('mouseleave', () => set(i, false)); });
}
function plateShell(root, title, lede, legendTitle) {
  const sec = document.createElement('section'); sec.className = 'plate-section';
  sec.innerHTML = `<div class="plate-head"><h2>${title}</h2><p>${lede}</p></div>`;
  const wrap = document.createElement('div'); wrap.className = 'plate';
  const figWrap = document.createElement('div'); figWrap.style.minWidth = '0';
  const legend = document.createElement('div'); legend.className = 'legend'; legend.innerHTML = `<h3>${legendTitle}</h3>`;
  wrap.append(figWrap, legend); sec.append(wrap); root.append(sec);
  return { figWrap, legend, sec };
}

// =====================================================================
// SKIN
// =====================================================================
function drawSkin(F) {
  const { ctx, W, H } = F;
  const X0 = 40, X1 = W - 40, TOP = 150, BOT = H - 30;
  const surf = x => TOP + 3 * Math.sin(x / 23) + 2 * Math.sin(x / 7.3);
  const dej = x => TOP + 52 + 13 * Math.sin((x - 20) / 17) + 4 * Math.sin(x / 6.1); // dermo-epidermal junction (rete ridges)
  const pap = x => TOP + 118 + 6 * Math.sin(x / 40);        // papillary / reticular boundary
  const hyp = x => TOP + 370 + 14 * Math.sin(x / 70) + 8 * Math.sin(x / 23);   // dermis / hypodermis
  const fasc = x => BOT - 26 + 4 * Math.sin(x / 50);
  // background stage
  ctx.fillStyle = '#05080b'; ctx.fillRect(0, 0, W, H);
  // top surface strip in perspective (skin surface with hairs)
  const SK = 64, SKY = 70;
  ctx.save();
  ctx.beginPath(); ctx.moveTo(X0, surf(X0)); for (let x = X0; x <= X1; x += 4) ctx.lineTo(x, surf(x));
  ctx.lineTo(X1 + SK, TOP - SKY); ctx.lineTo(X0 + SK, TOP - SKY); ctx.closePath(); ctx.clip();
  ctx.restore();
  shade(ctx, W, H, (c) => { c.moveTo(X0, surf(X0)); for (let x = X0; x <= X1; x += 4) c.lineTo(x, surf(x)); c.lineTo(X1 + SK, TOP - SKY); c.lineTo(X0 + SK, TOP - SKY); c.closePath(); }, (x, y) => {
    const n = fbm(x / 9, y / 4), pore = vnoise(x / 3.1, y / 1.6) > .86 ? .82 : 1;
    const t = (y - (TOP - SKY)) / SKY;
    const c = mix([232, 186, 160], [214, 158, 132], n * .8 + t * .2);
    return [c[0] * pore, c[1] * pore, c[2] * pore];
  }, 1, TOP - SKY - 2, TOP + 8);
  ctx.save();
  ctx.beginPath(); ctx.moveTo(X0, surf(X0)); for (let x = X0; x <= X1; x += 4) ctx.lineTo(x, surf(x));
  ctx.lineTo(X1 + SK, TOP - SKY); ctx.lineTo(X0 + SK, TOP - SKY); ctx.closePath(); ctx.clip();
  // skin lines (glyphic furrows)
  ctx.strokeStyle = 'rgba(150,95,75,.35)'; ctx.lineWidth = 1;
  for (let k = 0; k < 9; k++) { ctx.beginPath(); for (let x = X0; x < X1 + SK; x += 8) { const y = TOP - SKY + 8 + k * 8 + 2 * Math.sin(x / 31 + k); ctx.lineTo(x + (y - TOP) * -0.9, y); } ctx.stroke(); }
  ctx.restore();
  // ---------- front face layers ----------
  const face = (top, bot) => (c) => { c.moveTo(X0, top(X0)); for (let x = X0; x <= X1; x += 2) c.lineTo(x, top(x)); for (let x = X1; x >= X0; x -= 2) c.lineTo(x, bot(x)); c.closePath(); };
  // hypodermis: fat lobules (Voronoi-ish cells) with septa
  const seeds = []; const R = rng(7);
  for (let i = 0; i < 520; i++) seeds.push([X0 + R() * (X1 - X0), TOP + 330 + R() * (BOT - TOP - 330)]);
  const vor = voronoi(seeds);
  shade(ctx, W, H, face(hyp, fasc), (x, y) => {
    const edge = vor(x, y);
    const lob = fbm(x / 60, y / 60);
    if (edge < 1.6) return rgb(236, 218, 190);
    if (lob > .72 && edge < 3.2) return rgb(226, 205, 178);
    const c = mix([247, 222, 140], [233, 196, 98], fbm(x / 18, y / 18) * .7 + (edge < 4 ? .25 : 0));
    return rgb(c[0], c[1], c[2]);
  }, 1, TOP + 330, BOT);
  // reticular dermis: dense interwoven collagen
  shade(ctx, W, H, face(pap, hyp), (x, y) => {
    const f = Math.sin((x + 18 * fbm(x / 40, y / 30)) / 5.5 + y / 9) * .5 + .5;
    const g = fbm(x / 14, y / 6);
    const c = mix([214, 150, 150], [240, 196, 192], f * .45 + g * .55);
    return rgb(c[0], c[1], c[2]);
  }, 1, TOP + 100, TOP + 400);
  // fine fibre strokes
  ctx.save(); ctx.beginPath(); face(pap, hyp)(ctx); ctx.clip();
  const R2 = rng(11); ctx.strokeStyle = 'rgba(160,90,95,.25)'; ctx.lineWidth = 1.2;
  for (let i = 0; i < 520; i++) { const x = X0 + R2() * (X1 - X0), y = TOP + 120 + R2() * 260, a = (R2() - .5) * 1.1, l = 18 + R2() * 30; ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + Math.cos(a) * l * .5, y + Math.sin(a) * l * .5 + (R2() - .5) * 8, x + Math.cos(a) * l, y + Math.sin(a) * l); ctx.stroke(); }
  ctx.restore();
  // papillary dermis: loose, lighter
  shade(ctx, W, H, face(dej, pap), (x, y) => { const c = mix([243, 205, 200], [250, 222, 216], fbm(x / 7, y / 7)); return rgb(c[0], c[1], c[2]); }, 1, TOP + 30, TOP + 130);
  // epidermis strata
  shade(ctx, W, H, face(surf, dej), (x, y) => {
    const ds = y - surf(x), dd = dej(x) - y;
    if (ds < 7) { // corneum: flakes
      const fl = Math.sin(y * 1.9 + vnoise(x / 9, y) * 4) * .5 + .5;
      const c = mix([224, 196, 170], [242, 226, 206], fl); return rgb(c[0], c[1], c[2]);
    }
    if (ds < 12) { // granulosum: flattened cells with dark granules
      const gr = vnoise(x / 1.4, y / 1.4) > .74 ? .55 : 1;
      return rgb(196 * gr, 140 * gr, 150 * gr);
    }
    if (dd < 5) { // basale: columnar cells with nuclei + melanin
      const cell = Math.sin(x * 1.05) * .5 + .5;
      const mel = vnoise(x / 22, 1) > .7 ? .62 : 1;
      const c = mix([128, 82, 118], [170, 118, 150], cell); return rgb(c[0] * mel, c[1] * mel, c[2] * mel);
    }
    // spinosum: polygonal cells with round nuclei
    const cx = Math.round(x / 7) * 7 + (Math.round(y / 7) % 2) * 3.5, cy = Math.round(y / 7) * 7;
    const r = Math.hypot(x - cx, y - cy);
    if (r < 1.8) return rgb(110, 70, 120);
    const c = mix([214, 168, 190], [232, 196, 212], vnoise(x / 4, y / 4)); return rgb(c[0], c[1], c[2]);
  }, 1, TOP - 8, TOP + 80);
  // cell borders in spinosum
  ctx.save(); ctx.beginPath(); face(x => surf(x) + 12, x => dej(x) - 5)(ctx); ctx.clip();
  ctx.strokeStyle = 'rgba(150,100,130,.35)'; ctx.lineWidth = .7;
  for (let y = TOP; y < TOP + 80; y += 7) for (let x = X0; x < X1; x += 7) { ctx.strokeRect(x + (Math.round(y / 7) % 2) * 3.5, y, 7, 7); }
  ctx.restore();
  // deep fascia / muscle strip
  shade(ctx, W, H, face(fasc, () => BOT), (x, y) => { const s = Math.sin(y * 1.3 + x / 60) * .5 + .5; const c = mix([150, 48, 42], [178, 70, 60], s); return rgb(c[0], c[1], c[2]); }, 1, BOT - 40, BOT);
  ctx.strokeStyle = 'rgba(240,232,220,.9)'; ctx.lineWidth = 3; ctx.beginPath(); for (let x = X0; x <= X1; x += 4) ctx.lineTo(x, fasc(x)); ctx.stroke();

  // ---------- vessels ----------
  const artC = '#c42a25', venC = '#3554b0', lymC = '#8fc25a', nerC = '#e9c94a';
  // cutaneous (deep) plexus at dermis-hypodermis junction
  const deepA = curve(t => [t, hyp(t) - 6 + 4 * Math.sin(t / 30)], X0 + 10, X1 - 10);
  const deepV = curve(t => [t, hyp(t) + 8 + 4 * Math.sin(t / 26 + 1)], X0 + 10, X1 - 10);
  tube(ctx, deepV, 9, venC, '#1b2c66'); tube(ctx, deepA, 7, artC, '#6d1210');
  // subpapillary plexus
  const subA = curve(t => [t, pap(t) - 4 + 3 * Math.sin(t / 22)], X0 + 10, X1 - 10);
  const subV = curve(t => [t, pap(t) + 4 + 3 * Math.sin(t / 19 + 2)], X0 + 10, X1 - 10);
  tube(ctx, subV, 4.5, venC, '#1b2c66'); tube(ctx, subA, 3.5, artC, '#6d1210');
  // perforating vessels between plexuses
  for (const x of [205, 470, 690, 960]) {
    tube(ctx, curve(t => [x + 6 * Math.sin(t / 30), t], pap(x), hyp(x) - 4), 3.5, artC, '#6d1210');
    tube(ctx, curve(t => [x + 14 + 6 * Math.sin(t / 28 + 1), t], pap(x) + 4, hyp(x) + 8), 4.5, venC, '#1b2c66');
  }
  // capillary loops in each dermal papilla (peaks of dej = papilla tips go up)
  for (let x = X0 + 6; x < X1 - 6; x += 2) {
    const isPeak = dej(x) < dej(x - 2) && dej(x) <= dej(x + 2);
    if (!isPeak) continue;
    const base = pap(x) - 4, tip = dej(x) + 4;
    ctx.lineWidth = 1.6; ctx.strokeStyle = artC; ctx.beginPath(); ctx.moveTo(x - 2, base); ctx.bezierCurveTo(x - 3, tip + 10, x - 1, tip, x, tip); ctx.stroke();
    ctx.strokeStyle = venC; ctx.beginPath(); ctx.moveTo(x, tip); ctx.bezierCurveTo(x + 1, tip, x + 3, tip + 10, x + 2, base); ctx.stroke();
  }
  // lymphatic
  tube(ctx, curve(t => [t, pap(t) + 40 + 10 * Math.sin(t / 45)], X0 + 10, X1 - 10), 4, lymC, '#4b6e2a');

  // ---------- hair follicle ----------
  const hair = (x0, ang, len, scale) => {
    const dx = Math.sin(ang), dy = Math.cos(ang);
    const top = [x0, surf(x0)];
    const bulb = [x0 + dx * len, surf(x0) + dy * len];
    const nx = dy, ny = -dx; // normal
    const w = 15 * scale;
    // outer root sheath
    ctx.beginPath();
    ctx.moveTo(top[0] - nx * w, top[1] - ny * w); ctx.lineTo(bulb[0] - nx * w * 1.05, bulb[1] - ny * w * 1.05);
    ctx.arc(bulb[0], bulb[1], w * 1.35, ang + Math.PI * 1.0 - Math.PI / 2 - Math.PI, ang + Math.PI / 2 - Math.PI, false);
    ctx.lineTo(top[0] + nx * w, top[1] + ny * w); ctx.closePath();
    ctx.fillStyle = '#d7a6b6'; ctx.fill(); ctx.strokeStyle = '#a06a80'; ctx.lineWidth = 1.2; ctx.stroke();
    // inner root sheath
    ctx.beginPath(); ctx.moveTo(top[0] - nx * w * .55, top[1] - ny * w * .55); ctx.lineTo(bulb[0] - nx * w * .6, bulb[1] - ny * w * .6);
    ctx.lineTo(bulb[0] + nx * w * .6, bulb[1] + ny * w * .6); ctx.lineTo(top[0] + nx * w * .55, top[1] + ny * w * .55); ctx.closePath();
    ctx.fillStyle = '#e7c58c'; ctx.fill();
    // bulb (matrix) + dermal papilla
    ctx.beginPath(); ctx.arc(bulb[0], bulb[1], w * 1.2, 0, TAU); ctx.fillStyle = '#8a5a6e'; ctx.fill();
    ctx.beginPath(); ctx.ellipse(bulb[0] + dx * 4, bulb[1] + dy * 4, w * .55, w * .75, -ang, 0, TAU); ctx.fillStyle = '#f0c7c0'; ctx.fill();
    // capillary in papilla
    ctx.strokeStyle = artC; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.moveTo(bulb[0] + dx * 22, bulb[1] + dy * 22); ctx.lineTo(bulb[0] + dx * 4, bulb[1] + dy * 4); ctx.stroke();
    // shaft
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#3b2618'; ctx.lineWidth = 7 * scale;
    ctx.beginPath(); ctx.moveTo(bulb[0] - dx * 6, bulb[1] - dy * 6); ctx.lineTo(top[0] - dx * 120, top[1] - dy * 120); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,.18)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(bulb[0] - dx * 10 - 2, bulb[1] - dy * 10); ctx.lineTo(top[0] - dx * 118 - 2, top[1] - dy * 118); ctx.stroke();
    return { top, bulb, dx, dy, nx, ny, w };
  };
  const H1 = hair(330, -0.42, 360, 1), H2 = hair(842, -0.36, 250, .7);
  // sebaceous glands (lobulated acini) beside follicle
  const seb = (h, side, at, s = 1) => {
    const px = h.top[0] + h.dx * at + h.nx * side * (h.w + 22 * s), py = h.top[1] + h.dy * at + h.ny * side * (h.w + 22 * s);
    const R3 = rng(Math.round(px));
    for (let i = 0; i < 6; i++) {
      const ax = px + (R3() - .5) * 34 * s, ay = py + (R3() - .5) * 40 * s, r = (11 + R3() * 7) * s;
      const gr = ctx.createRadialGradient(ax - r * .3, ay - r * .3, 1, ax, ay, r);
      gr.addColorStop(0, '#fbf0c6'); gr.addColorStop(.7, '#ead08a'); gr.addColorStop(1, '#b8954e');
      ctx.beginPath(); ctx.arc(ax, ay, r, 0, TAU); ctx.fillStyle = gr; ctx.fill(); ctx.strokeStyle = '#9d7b3c'; ctx.lineWidth = 1; ctx.stroke();
      for (let k = 0; k < 4; k++) { ctx.beginPath(); ctx.arc(ax + (R3() - .5) * r, ay + (R3() - .5) * r, 1.6, 0, TAU); ctx.fillStyle = '#8b6a2e'; ctx.fill(); }
    }
    // duct into follicle
    ctx.strokeStyle = '#c9a65c'; ctx.lineWidth = 5 * s; ctx.beginPath(); ctx.moveTo(px - h.nx * side * 10, py - h.ny * side * 10); ctx.lineTo(h.top[0] + h.dx * (at - 16) + h.nx * side * h.w * .6, h.top[1] + h.dy * (at - 16) + h.ny * side * h.w * .6); ctx.stroke();
    return [px, py];
  };
  const S1 = seb(H1, 1, 105), S1b = seb(H1, -1, 95, .8), S2 = seb(H2, 1, 80, .7);
  void S1b;
  // arrector pili: from follicle bulge to papillary dermis
  const ap = (h, at, ex, ey) => {
    const bx = h.top[0] + h.dx * at + h.nx * h.w, by = h.top[1] + h.dy * at + h.ny * h.w;
    ctx.save(); ctx.lineCap = 'round';
    for (let k = -2; k <= 2; k++) { ctx.strokeStyle = k % 2 ? '#a7463e' : '#bd5a4f'; ctx.lineWidth = 2.4; ctx.beginPath(); ctx.moveTo(bx + k * 1.5, by + k); ctx.quadraticCurveTo((bx + ex) / 2 + 14, (by + ey) / 2 + 6, ex + k * 2, ey + k); ctx.stroke(); }
    ctx.restore();
    return [(bx + ex) / 2 + 8, (by + ey) / 2 + 4];
  };
  const AP1 = ap(H1, 185, 452, pap(452) - 18), AP2 = ap(H2, 130, 935, pap(935) - 16);
  void AP2;
  // eccrine sweat gland: coiled tubule at the dermis/hypodermis junction + duct + pore
  const gx = 595, gy = hyp(595) + 30;
  ctx.save();
  for (let k = 0; k < 26; k++) {
    const a = k * .9, r = 10 + (k % 5) * 4;
    const x = gx + Math.cos(a) * r + (k % 3) * 3, y = gy + Math.sin(a) * r * .7;
    ctx.beginPath(); ctx.arc(x, y, 6.5, 0, TAU); ctx.fillStyle = '#c9a9d6'; ctx.fill(); ctx.strokeStyle = '#7b5a8c'; ctx.lineWidth = 1; ctx.stroke();
    ctx.beginPath(); ctx.arc(x, y, 2, 0, TAU); ctx.fillStyle = '#f4ecf6'; ctx.fill();
  }
  ctx.restore();
  const duct = curve(t => [gx + 14 * Math.sin(t / 26) + (t < dej(gx) ? 6 * Math.sin(t / 3.5) : 0), t], surf(gx) + 1, gy - 18, 120);
  tube(ctx, duct, 4.5, '#c9a9d6', '#7b5a8c');
  ctx.beginPath(); ctx.ellipse(gx + 14 * Math.sin(surf(gx) / 26), surf(gx), 5, 2, 0, 0, TAU); ctx.fillStyle = '#5b3a46'; ctx.fill();
  // nerves
  const nerve = curve(t => [t, hyp(t) - 26 + 8 * Math.sin(t / 37)], X0 + 10, X1 - 10);
  tube(ctx, nerve, 4, nerC, '#8a6c12');
  // free nerve endings into epidermis
  for (const x of [520, 548, 1010]) { ctx.strokeStyle = nerC; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.moveTo(x + 10, pap(x) + 20); ctx.bezierCurveTo(x, pap(x) - 20, x + 6, dej(x) + 10, x - 2, dej(x) - 14); ctx.stroke(); }
  // Meissner corpuscle in a papilla
  const mx = 1072, my = dej(1072) + 20;
  ctx.save(); ctx.translate(mx, my);
  ctx.beginPath(); ctx.ellipse(0, 0, 7, 13, 0, 0, TAU); ctx.fillStyle = '#efe2b8'; ctx.fill(); ctx.strokeStyle = '#a08a40'; ctx.stroke();
  for (let k = -10; k <= 10; k += 3.5) { ctx.beginPath(); ctx.moveTo(-6, k); ctx.quadraticCurveTo(0, k + 2.5, 6, k); ctx.strokeStyle = '#b99a3e'; ctx.stroke(); }
  ctx.restore();
  ctx.strokeStyle = nerC; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(mx, my + 13); ctx.bezierCurveTo(mx + 6, my + 60, mx - 20, pap(mx) + 50, mx - 40, hyp(mx) - 30); ctx.stroke();
  // Ruffini ending in reticular dermis
  const rx = 1010, ry = pap(1010) + 120;
  ctx.save(); ctx.translate(rx, ry); ctx.rotate(-.3);
  ctx.beginPath(); ctx.ellipse(0, 0, 26, 7, 0, 0, TAU); ctx.fillStyle = 'rgba(240,226,180,.9)'; ctx.fill(); ctx.strokeStyle = '#a08a40'; ctx.stroke();
  ctx.strokeStyle = '#c4a23a'; for (let k = -20; k < 20; k += 5) { ctx.beginPath(); ctx.moveTo(k, -4); ctx.lineTo(k + 4, 4); ctx.stroke(); }
  ctx.restore();
  // Pacinian (lamellar) corpuscle in hypodermis
  const px = 980, py = hyp(980) + 120;
  ctx.save(); ctx.translate(px, py); ctx.rotate(.35);
  for (let r = 34; r > 3; r -= 3.2) { ctx.beginPath(); ctx.ellipse(0, 0, r * .62, r, 0, 0, TAU); ctx.fillStyle = r % 2 < 1 ? '#f2e7cf' : '#e5d4b0'; ctx.fill(); ctx.strokeStyle = 'rgba(150,120,70,.55)'; ctx.lineWidth = .8; ctx.stroke(); }
  ctx.restore();
  ctx.strokeStyle = nerC; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(px + 12, py + 32); ctx.bezierCurveTo(px + 40, py + 70, px + 80, py + 90, X1 - 10, py + 96); ctx.stroke();
  // melanocytes & Merkel cell markers in basal layer
  for (const x of [150, 640, 1110]) { const y = dej(x) - 3; ctx.fillStyle = '#3d2015'; ctx.beginPath(); ctx.arc(x, y, 3.2, 0, TAU); ctx.fill(); ctx.strokeStyle = '#3d2015'; ctx.lineWidth = 1.1; for (const a of [-2.3, -1.6, -.9]) { ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * 11, y + Math.sin(a) * 11); ctx.stroke(); } }
  const mkx = 760, mky = dej(760) - 3; ctx.fillStyle = '#e9f0f5'; ctx.beginPath(); ctx.arc(mkx, mky, 3.4, 0, TAU); ctx.fill(); ctx.strokeStyle = nerC; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(mkx, mky + 3); ctx.bezierCurveTo(mkx + 4, mky + 30, mkx - 10, pap(mkx), mkx - 6, pap(mkx) + 40); ctx.stroke();
  // face edge lines
  ctx.strokeStyle = 'rgba(0,0,0,.35)'; ctx.lineWidth = 1;
  for (const f of [dej, pap, hyp]) { ctx.beginPath(); for (let x = X0; x <= X1; x += 3) ctx.lineTo(x, f(x)); ctx.stroke(); }
  // block side shading
  const gr = ctx.createLinearGradient(X1 - 30, 0, X1, 0); gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,.25)'); ctx.fillStyle = gr; ctx.fillRect(X1 - 30, TOP - 10, 30, BOT - TOP + 10);

  return {
    surf, dej, pap, hyp, fasc, H1, H2, S1, S2, AP1, gland: [gx, gy], duct, meiss: [mx, my], ruff: [rx, ry], pac: [px, py], mel: [640, dej(640) - 3], merkel: [mkx, mky],
    deepA, deepV, subA, nerve,
  };
}

const SKIN_ITEMS = (g) => [
  { name: 'Stratum corneum', at: [190, g.surf(190) + 3], label: [70, 96], desc: '15–20 layers of flattened, dead keratin-filled cells (corneocytes) held in a lipid mortar; the main water barrier. Shed continuously.' },
  { name: 'Stratum granulosum', at: [250, g.surf(250) + 9], label: [70, 118], desc: 'Cells flatten and fill with keratohyalin granules and lamellar bodies that release barrier lipids; nuclei break down here.' },
  { name: 'Stratum spinosum', at: [292, g.surf(292) + 26], label: [70, 140], desc: 'Several layers of polygonal keratinocytes joined by desmosomes (the "spines"). Langerhans cells sit here.' },
  { name: 'Stratum basale', at: [612, g.dej(612) - 3], label: [70, 162], desc: 'Single layer of dividing cuboidal stem cells on the basement membrane. About 1 in 10 cells is a melanocyte.', note: 'Thick skin of palms and soles adds a stratum lucidum between corneum and granulosum; scalp and face are thin skin.' },
  { name: 'Melanocyte', at: g.mel, label: [1160, 112], desc: 'Neural-crest cell whose dendrites pass melanin granules to roughly 36 surrounding keratinocytes, shielding nuclei from UV.' },
  { name: 'Merkel cell', at: g.merkel, label: [1160, 134], desc: 'Slowly adapting mechanoreceptor in the basal layer, contacted by a disc-shaped nerve ending; senses sustained light touch.' },
  { name: 'Dermal papilla & rete ridge', at: [404, g.dej(404) + 8], label: [70, 222], desc: 'Interlocking finger-like projections of dermis (papillae) and epidermis (rete ridges) resist shear and carry capillaries close to the surface.' },
  { name: 'Capillary loop', at: [458, g.pap(458) - 26], label: [70, 244], desc: 'Hairpin loops in each papilla nourish the avascular epidermis and help regulate heat loss.' },
  { name: 'Papillary dermis', at: [140, g.pap(140) - 14], label: [70, 266], desc: 'Thin, loose areolar connective tissue with fine collagen (type III) and elastic fibres, many capillaries and touch receptors.' },
  { name: 'Subpapillary plexus', at: [250, g.pap(250) - 3], label: [70, 290], desc: 'Horizontal arteriovenous network at the papillary–reticular junction that feeds the capillary loops.' },
  { name: 'Reticular dermis', at: [120, g.pap(120) + 150], label: [70, 390], desc: 'Thick, dense irregular connective tissue of interwoven type I collagen bundles and elastic fibres; gives skin its strength and tension (Langer) lines.' },
  { name: 'Lymphatic vessel', at: [700, g.pap(700) + 40 + 10 * Math.sin(700 / 45)], label: [1160, 300], desc: 'Blind-ending lymphatic capillaries drain interstitial fluid toward regional nodes.' },
  { name: 'Hair shaft', at: [H1x(g, -60), H1y(g, -60)], label: [1160, 70], desc: 'Keratinised medulla, cortex and cuticle. Scalp hairs grow about 1 cm a month during the anagen phase.' },
  { name: 'Hair follicle (root sheaths)', short: 'Hair follicle', at: [g.H1.top[0] + g.H1.dx * 240, g.H1.top[1] + g.H1.dy * 240], label: [70, 452], desc: 'Epidermal down-growth with an outer root sheath (continuous with epidermis) and an inner root sheath that moulds the hair.' },
  { name: 'Sebaceous gland', at: g.S1, label: [1160, 214], desc: 'Holocrine gland that empties sebum into the follicle canal; densest on the scalp and face.' },
  { name: 'Arrector pili muscle', at: g.AP1, label: [1160, 246], desc: 'Smooth muscle from the follicle bulge to the papillary dermis; sympathetic contraction raises the hair ("goose bumps") and squeezes the sebaceous gland.' },
  { name: 'Hair bulb & papilla', at: [g.H1.bulb[0], g.H1.bulb[1]], label: [70, 560], desc: 'Germinative matrix cells capping a vascular connective-tissue papilla; melanocytes here pigment the hair.' },
  { name: 'Eccrine sweat gland', at: g.gland, label: [1160, 520], desc: 'Coiled secretory tubule in the deep dermis/hypodermis; cholinergic sympathetic fibres drive thermoregulatory sweating.' },
  { name: 'Sweat duct & pore', at: [g.duct[40][0], g.duct[40][1]], label: [1160, 190], desc: 'The duct spirals through the epidermis to open on the surface as a sweat pore.' },
  { name: 'Meissner corpuscle', at: g.meiss, label: [1160, 156], desc: 'Encapsulated rapidly adapting receptor in dermal papillae for light, discriminative touch; densest on lips and fingertips.' },
  { name: 'Free nerve endings', at: [520, g.dej(520) + 12], label: [1160, 178], desc: 'Unencapsulated terminals reaching the epidermis; pain, temperature and itch.' },
  { name: 'Ruffini ending', at: g.ruff, label: [1160, 380], desc: 'Spindle-shaped, slowly adapting stretch receptor aligned with collagen in the reticular dermis.' },
  { name: 'Cutaneous nerve', at: [380, g.hyp(380) - 26 + 8 * Math.sin(380 / 37)], label: [70, 506], desc: 'Mixed bundle of sensory and sympathetic (sudomotor, vasomotor, pilomotor) fibres running with the vessels.' },
  { name: 'Cutaneous (deep) plexus — artery', short: 'Deep plexus — artery', at: [g.deepA[30][0], g.deepA[30][1]], label: [70, 530], desc: 'Arterial network at the dermis–hypodermis junction fed by musculocutaneous and septocutaneous perforators.' },
  { name: 'Cutaneous plexus — vein', short: 'Deep plexus — vein', at: [g.deepV[44][0], g.deepV[44][1]], label: [1160, 560], desc: 'Accompanying venous plexus; in the scalp these veins connect through emissary veins to the dural sinuses.' },
  { name: 'Pacinian (lamellar) corpuscle', short: 'Pacinian corpuscle', at: g.pac, label: [1160, 640], desc: 'Onion-like capsule of 20–60 lamellae around an axon terminal; rapidly adapting, senses vibration and deep pressure.' },
  { name: 'Hypodermis (subcutaneous fat)', short: 'Hypodermis (fat)', at: [180, g.hyp(180) + 110], label: [70, 640], desc: 'Lobules of adipocytes separated by fibrous septa (retinacula cutis) that anchor skin to the deep fascia; insulation, energy store, cushioning.' },
  { name: 'Deep fascia & muscle', at: [600, g.fasc(600) + 10], label: [1160, 700], desc: 'Dense fascia over skeletal muscle. In the scalp this level is the epicranial aponeurosis (galea) instead.' },
];
function H1x(g, d) { return g.H1.top[0] + g.H1.dx * d; }
function H1y(g, d) { return g.H1.top[1] + g.H1.dy * d; }

// =====================================================================
// SCALP → CORTEX
// =====================================================================
function drawScalp(F) {
  const { ctx, W, H } = F;
  const X0 = 40, X1 = W - 40;
  const mid = 900; // midline (superior sagittal sinus)
  const yS = x => 112 + 2 * Math.sin(x / 19), yC = x => 160 + 2 * Math.sin(x / 33), yA = x => 236 + 3 * Math.sin(x / 80), yL = x => 254 + 2 * Math.sin(x / 70);
  const yP = x => 286 + 2 * Math.sin(x / 90), yOT = x => 296, yD = x => 330 + 6 * Math.sin(x / 120), yIT = x => 380 + 4 * Math.sin(x / 110);
  const yDura = x => 398 + 3 * Math.sin(x / 100), yArach = x => 418 + 2 * Math.sin(x / 80);
  const cortexTop = x => 448 + 26 * Math.max(0, Math.sin(x / 34)) ** 0.6 + 8 * Math.sin(x / 13);
  ctx.fillStyle = '#05080b'; ctx.fillRect(0, 0, W, H);
  const band = (top, bot) => (c) => { c.moveTo(X0, top(X0)); for (let x = X0; x <= X1; x += 2) c.lineTo(x, top(x)); for (let x = X1; x >= X0; x -= 2) c.lineTo(x, bot(x)); c.closePath(); };
  // hair above
  const R = rng(3);
  ctx.lineCap = 'round';
  for (let i = 0; i < 160; i++) { const x = X0 + R() * (X1 - X0), y = yS(x); const a = -1.9 + R() * .6, l = 40 + R() * 70; ctx.strokeStyle = R() > .5 ? '#3a2618' : '#2a1b11'; ctx.lineWidth = 2 + R() * 1.3; ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + Math.cos(a) * l * .6 + 10, y + Math.sin(a) * l * .6, x + Math.cos(a) * l, y + Math.sin(a) * l); ctx.stroke(); }
  // S: skin (epidermis + dermis)
  shade(ctx, W, H, band(yS, yC), (x, y) => {
    if (y - yS(x) < 4) return rgb(206, 150, 160);
    const f = fbm(x / 8, y / 5); const c = mix([226, 160, 158], [240, 190, 186], f); return rgb(c[0], c[1], c[2]);
  }, 2);
  // C: dense connective tissue with fat lobules and fibrous septa
  shade(ctx, W, H, band(yC, yA), (x, y) => {
    const s = Math.abs(Math.sin(x / 26 + vnoise(x / 30, y / 20) * 2.2));
    if (s < .1) return rgb(236, 226, 214);
    const c = mix([246, 220, 140], [230, 193, 100], fbm(x / 14, y / 12)); return rgb(c[0], c[1], c[2]);
  }, 2);
  // follicles crossing into C
  for (let i = 0; i < 26; i++) { const x = X0 + 30 + i * 43 + (hash2(i, 3) - .5) * 20; const y0 = yS(x), y1 = yC(x) + 34 + hash2(i, 5) * 24; ctx.strokeStyle = '#c993a4'; ctx.lineWidth = 9; ctx.beginPath(); ctx.moveTo(x, y0); ctx.lineTo(x - 18, y1); ctx.stroke(); ctx.strokeStyle = '#3a2618'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(x, y0); ctx.lineTo(x - 17, y1 - 4); ctx.stroke(); ctx.fillStyle = '#8a5a6e'; ctx.beginPath(); ctx.arc(x - 18, y1, 6, 0, TAU); ctx.fill(); }
  // vessels in C (superficial temporal / occipital branches in cross-section)
  const vessels = [[260, 205, 9, '#c42a25'], [282, 210, 12, '#3554b0'], [610, 200, 8, '#c42a25'], [632, 206, 11, '#3554b0'], [1090, 202, 8, '#c42a25'], [1112, 208, 10, '#3554b0']];
  for (const [x, y, r, c] of vessels) { const g = ctx.createRadialGradient(x - r * .3, y - r * .3, 1, x, y, r); g.addColorStop(0, '#fff'); g.addColorStop(.25, c); g.addColorStop(1, c); ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fillStyle = g; ctx.fill(); ctx.strokeStyle = 'rgba(0,0,0,.5)'; ctx.stroke(); }
  // nerve
  ctx.beginPath(); ctx.arc(300, 196, 6, 0, TAU); ctx.fillStyle = '#e9c94a'; ctx.fill();
  // A: galea aponeurotica
  shade(ctx, W, H, band(yA, yL), (x, y) => { const f = Math.sin(x / 2.2 + y * .3) * .5 + .5; const c = mix([226, 226, 220], [248, 248, 244], f); return rgb(c[0], c[1], c[2]); }, 1);
  // L: loose areolar tissue
  shade(ctx, W, H, band(yL, yP), (x, y) => { const f = fbm(x / 6, y / 6); return f > .62 ? rgb(232, 214, 210) : rgb(56, 40, 44); }, 2);
  // P: pericranium
  shade(ctx, W, H, band(yP, yOT), () => rgb(236, 226, 212), 2);
  // outer table / diploe / inner table
  shade(ctx, W, H, band(yOT, x => yOT(x) + 14), (x, y) => { const c = mix([232, 222, 196], [246, 238, 218], fbm(x / 10, y / 3)); return rgb(c[0], c[1], c[2]); }, 2);
  shade(ctx, W, H, band(x => yOT(x) + 14, x => yIT(x) - 12), (x, y) => {
    const t = fbm(x / 7, y / 7);
    if (t > .56) { const c = mix([226, 214, 184], [244, 234, 210], t); return rgb(c[0], c[1], c[2]); }
    const c = mix([168, 58, 54], [205, 110, 80], t * 1.6); return rgb(c[0], c[1], c[2]); // red marrow
  }, 2);
  shade(ctx, W, H, band(x => yIT(x) - 12, yIT), (x, y) => { const c = mix([232, 222, 196], [246, 238, 218], fbm(x / 10, y / 3)); return rgb(c[0], c[1], c[2]); }, 2);
  // diploic vein
  tube(ctx, curve(t => [t, 342 + 6 * Math.sin(t / 60)], 120, 520), 7, '#3554b0', '#1b2c66');
  // emissary vein crossing L, P and skull to the sinus region
  tube(ctx, [[760, yC(760) + 50], [770, yL(770) + 10], [782, yIT(782)], [800, yDura(800) + 4], [mid - 40, 405]], 6, '#3554b0', '#1b2c66');
  // dura (periosteal + meningeal) splitting into the superior sagittal sinus at the midline
  const sinusPath = (c) => { c.moveTo(mid - 64, yDura(mid - 64) - 8); c.lineTo(mid + 64, yDura(mid + 64) - 8); c.lineTo(mid, 520); c.closePath(); };
  shade(ctx, W, H, band(yIT, yDura), (x, y) => { const f = Math.sin(x / 3) * .5 + .5; const c = mix([206, 190, 160], [226, 212, 186], f * .5 + fbm(x / 8, y) * .5); return rgb(c[0], c[1], c[2]); }, 1);
  // falx cerebri
  ctx.beginPath(); ctx.moveTo(mid - 8, 500); ctx.lineTo(mid + 8, 500); ctx.lineTo(mid + 5, H - 20); ctx.lineTo(mid - 5, H - 20); ctx.closePath(); ctx.fillStyle = '#dbcaa8'; ctx.fill();
  // middle meningeal artery (in the dura, grooving the inner table)
  ctx.beginPath(); ctx.arc(330, yIT(330) + 2, 8, 0, TAU); ctx.fillStyle = '#c42a25'; ctx.fill(); ctx.strokeStyle = '#6d1210'; ctx.stroke();
  ctx.beginPath(); ctx.arc(352, yIT(352) + 3, 7, 0, TAU); ctx.fillStyle = '#3554b0'; ctx.fill();
  // arachnoid + subarachnoid space (CSF) + pia + cortex
  shade(ctx, W, H, band(yDura, x => yDura(x) + 4), () => rgb(240, 236, 232), 1); // subdural potential space boundary (arachnoid)
  shade(ctx, W, H, band(x => yDura(x) + 4, cortexTop), (x, y) => {
    const tr = Math.abs(Math.sin(x / 9 + y / 7)) < .06 ? 1 : 0; // arachnoid trabeculae
    if (tr) return rgb(220, 226, 232);
    const c = mix([22, 40, 60], [34, 62, 92], fbm(x / 20, y / 10)); return rgb(c[0], c[1], c[2]);
  }, 1);
  // grey matter
  const wmTop = x => cortexTop(x) + 86 + 10 * Math.sin(x / 26);
  shade(ctx, W, H, band(cortexTop, wmTop), (x, y) => {
    const d = (y - cortexTop(x)) / (wmTop(x) - cortexTop(x));
    const c = mix([196, 150, 140], [176, 128, 122], d * .6 + fbm(x / 5, y / 5) * .4);
    const dots = hash2(Math.floor(x / 2), Math.floor(y / 2)) > .93 ? .82 : 1; // neuron somata
    return rgb(c[0] * dots, c[1] * dots, c[2] * dots);
  }, 1);
  shade(ctx, W, H, band(wmTop, () => H - 20), (x, y) => { const c = mix([238, 230, 216], [248, 242, 232], fbm(x / 12, y / 30)); return rgb(c[0], c[1], c[2]); }, 2);
  // pia mater line over cortex (follows into sulci)
  ctx.strokeStyle = 'rgba(255,190,170,.9)'; ctx.lineWidth = 1.6; ctx.beginPath(); for (let x = X0; x <= X1; x += 2) ctx.lineTo(x, cortexTop(x) - 1); ctx.stroke();
  // cut the midline: interhemispheric fissure with falx
  ctx.fillStyle = '#05080b'; ctx.fillRect(mid - 10, 498, 20, H - 518);
  ctx.beginPath(); ctx.moveTo(mid - 6, 500); ctx.lineTo(mid + 6, 500); ctx.lineTo(mid + 4, H - 20); ctx.lineTo(mid - 4, H - 20); ctx.closePath(); ctx.fillStyle = '#dbcaa8'; ctx.fill();
  // superior sagittal sinus
  ctx.save(); ctx.beginPath(); sinusPath(ctx); ctx.fillStyle = '#d9c7a4'; ctx.fill();
  ctx.beginPath(); ctx.moveTo(mid - 52, yDura(mid - 52) - 2); ctx.lineTo(mid + 52, yDura(mid + 52) - 2); ctx.lineTo(mid, 505); ctx.closePath(); ctx.fillStyle = '#28408f'; ctx.fill();
  const gs = ctx.createLinearGradient(mid, 400, mid, 505); gs.addColorStop(0, 'rgba(255,255,255,.15)'); gs.addColorStop(1, 'rgba(0,0,0,.2)'); ctx.fillStyle = gs; ctx.fill();
  ctx.restore();
  // arachnoid granulations protruding into the sinus
  for (const [x, y, r] of [[mid - 30, 440, 11], [mid + 24, 452, 9]]) { ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fillStyle = '#e6eef4'; ctx.fill(); for (let k = 0; k < 6; k++) { ctx.beginPath(); ctx.arc(x + Math.cos(k) * r * .6, y + Math.sin(k) * r * .6, r * .35, 0, TAU); ctx.fillStyle = '#cfdbe4'; ctx.fill(); } }
  // bridging vein from cortex surface to the sinus
  tube(ctx, [[640, cortexTop(640) - 2], [700, yArach(700) + 6], [790, 420], [mid - 46, 412]], 6, '#3554b0', '#1b2c66');
  // cerebral artery & superficial cerebral vein in subarachnoid space
  for (const [x, c, r] of [[470, '#c42a25', 7], [1050, '#c42a25', 6], [520, '#3554b0', 8], [1150, '#3554b0', 7]]) { ctx.beginPath(); ctx.arc(x, cortexTop(x) - 12, r, 0, TAU); ctx.fillStyle = c; ctx.fill(); ctx.strokeStyle = 'rgba(0,0,0,.5)'; ctx.stroke(); }
  // band edge lines
  ctx.strokeStyle = 'rgba(0,0,0,.35)'; ctx.lineWidth = 1;
  for (const f of [yC, yA, yL, yP, yOT, yIT, yDura]) { ctx.beginPath(); for (let x = X0; x <= X1; x += 3) ctx.lineTo(x, f(x)); ctx.stroke(); }
  return { yS, yC, yA, yL, yP, yOT, yD, yIT, yDura, yArach, cortexTop, wmTop, mid };
}
const SCALP_ITEMS = (g) => [
  { name: 'S — Skin', at: [160, 140], label: [70, 40], desc: 'Thick hair-bearing skin with the most hair follicles and sebaceous glands in the body.' },
  { name: 'C — Connective tissue (dense)', short: 'C — Connective tissue', at: [430, 214], label: [70, 62], desc: 'Fat lobules bound in tough fibrous septa that tie skin to the galea. The vessels and nerves of the scalp run here.', note: 'Vessel walls are held open by the septa, so scalp wounds bleed profusely.' },
  { name: 'Scalp artery & vein', at: [260, 205], label: [70, 84], desc: 'Branches of the superficial temporal, occipital, posterior auricular, supraorbital and supratrochlear arteries anastomose freely.' },
  { name: 'Hair follicle', at: [554, 190], label: [1160, 40], desc: 'Scalp follicles reach deep into the connective-tissue layer; their bulbs survive superficial burns and abrasions.' },
  { name: 'A — Aponeurosis (galea aponeurotica)', short: 'A — Galea aponeurotica', at: [210, g.yA(210) + 9], label: [70, 236], desc: 'Tendinous sheet linking frontalis and occipitalis. Skin, connective tissue and galea move as one unit, the "scalp proper".', note: 'A wound that cuts the galea transversely gapes because the muscles pull it apart.' },
  { name: 'L — Loose areolar tissue', at: [140, g.yL(140) + 16], label: [70, 262], desc: 'Sparse connective tissue that lets the scalp slide over the skull; the plane surgeons use to raise scalp flaps.', note: '"Danger zone": blood and infection spread freely here and can reach the dural sinuses through emissary veins.' },
  { name: 'P — Pericranium', at: [520, g.yP(520) + 5], label: [70, 286], desc: 'Periosteum of the outer skull surface; firmly attached at sutures, so a cephalohematoma is limited to one bone.' },
  { name: 'Outer table', at: [600, 302], label: [70, 308], desc: 'Compact bone forming the outer surface of the calvaria.' },
  { name: 'Diploë', at: [640, 340], label: [70, 340], desc: 'Spongy bone between the tables containing red marrow.' },
  { name: 'Diploic vein', at: [300, 342 + 6 * Math.sin(300 / 60)], label: [1160, 340], desc: 'Valveless veins in channels within the diploë that drain into the dural sinuses and scalp veins.' },
  { name: 'Emissary vein', at: [772, g.yP(772) + 10], label: [1160, 288], desc: 'Valveless vein through a skull foramen linking scalp veins with the dural sinuses: the route for scalp infection to reach the cranial cavity.' },
  { name: 'Inner table', at: [560, g.yIT(560) - 6], label: [70, 376], desc: 'Thinner, more brittle compact bone; grooved by meningeal vessels.' },
  { name: 'Middle meningeal artery & vein', short: 'Middle meningeal vessels', at: [330, g.yIT(330) + 2], label: [70, 404], desc: 'Run between dura and bone. Tearing the artery after a temporal fracture causes an extradural (epidural) haematoma.' },
  { name: 'Dura mater (periosteal + meningeal)', short: 'Dura mater', at: [470, g.yDura(470) - 7], label: [70, 428], desc: 'Two fused layers: the periosteal layer lines the skull; the meningeal layer folds inward to form the falx and tentorium.' },
  { name: 'Superior sagittal sinus', at: [g.mid, 470], label: [1160, 452], desc: 'Venous channel between the two dural layers along the midline; receives cerebral veins and CSF.' },
  { name: 'Arachnoid granulation', at: [g.mid - 30, 440], label: [1160, 404], desc: 'Tufts of arachnoid protruding into the sinus through which CSF is reabsorbed into venous blood.' },
  { name: 'Falx cerebri', at: [g.mid, 650], label: [1160, 650], desc: 'Sickle-shaped fold of meningeal dura dipping between the cerebral hemispheres.' },
  { name: 'Bridging (superior cerebral) vein', short: 'Bridging vein', at: [742, 414], label: [1160, 380], desc: 'Crosses the subdural space to reach the sinus; tears in acceleration–deceleration injury cause a subdural haematoma.' },
  { name: 'Subdural space (potential)', at: [240, g.yDura(240) + 2], label: [70, 452], desc: 'Normally a potential space between dura and arachnoid; opens only when blood or fluid separates them.' },
  { name: 'Arachnoid mater', at: [380, g.yDura(380) + 4], label: [70, 474], desc: 'Thin avascular membrane bridging over the sulci, connected to the pia by trabeculae.' },
  { name: 'Subarachnoid space (CSF)', at: [200, g.cortexTop(200) - 10], label: [70, 500], desc: 'Filled with cerebrospinal fluid and containing the cerebral arteries and veins; bleeding here is a subarachnoid haemorrhage.' },
  { name: 'Cerebral artery & vein', at: [470, g.cortexTop(470) - 12], label: [1160, 474], desc: 'Branches of the cerebral arteries and superficial cerebral veins travel in the subarachnoid space before piercing the pia.' },
  { name: 'Pia mater', at: [276, g.cortexTop(276) - 1], label: [70, 526], desc: 'Delicate vascular membrane adherent to the brain surface, following every gyrus and sulcus.' },
  { name: 'Cerebral cortex (grey matter)', short: 'Cerebral cortex', at: [340, g.cortexTop(340) + 40], label: [70, 580], desc: 'Six-layered neocortex, 2–4 mm thick, containing neuronal cell bodies.' },
  { name: 'Sulcus & gyrus', at: [116, g.cortexTop(116) + 10], label: [70, 606], desc: 'Folding triples the cortical surface area; pia follows into every sulcus while arachnoid bridges over it.' },
  { name: 'White matter', at: [420, 690], label: [70, 700], desc: 'Myelinated axons connecting cortical areas (association, commissural and projection fibres).' },
];

// =====================================================================
// TEETH
// =====================================================================
const TOOTH_TYPES = {
  I1: { name: 'Central incisor', roots: { U: '1 (conical)', L: '1 (flattened)' }, cusps: 'Incisal edge (3 mamelons when newly erupted)', erupt: { U: '7–8 yr', L: '6–7 yr' }, prim: { erupt: { U: '8–12 mo', L: '6–10 mo' } }, fn: 'Cutting, biting', mesh: 'medial incisor' },
  I2: { name: 'Lateral incisor', roots: { U: '1', L: '1' }, cusps: 'Incisal edge', erupt: { U: '8–9 yr', L: '7–8 yr' }, prim: { erupt: { U: '9–13 mo', L: '10–16 mo' } }, fn: 'Cutting', mesh: 'lateral incisor' },
  C: { name: 'Canine', roots: { U: '1 (longest in the mouth, ~17 mm)', L: '1' }, cusps: '1 pointed cusp', erupt: { U: '11–12 yr', L: '9–10 yr' }, prim: { erupt: { U: '16–22 mo', L: '17–23 mo' } }, fn: 'Tearing, guiding the bite (canine guidance)', mesh: 'canine' },
  P1: { name: 'First premolar', roots: { U: '2 (buccal and palatal)', L: '1' }, cusps: { U: '2 (buccal, palatal)', L: '2 (large buccal, small lingual)' }, erupt: { U: '10–11 yr', L: '10–12 yr' }, fn: 'Tearing and grinding', mesh: 'first premolar' },
  P2: { name: 'Second premolar', roots: { U: '1', L: '1' }, cusps: { U: '2', L: '2–3' }, erupt: { U: '10–12 yr', L: '11–12 yr' }, fn: 'Grinding', mesh: 'second premolar' },
  M1: { name: 'First molar', roots: { U: '3 (mesiobuccal, distobuccal, palatal)', L: '2 (mesial, distal)' }, cusps: { U: '4 (+ cusp of Carabelli)', L: '5' }, erupt: { U: '6–7 yr', L: '6–7 yr' }, prim: { erupt: { U: '13–19 mo', L: '14–18 mo' } }, fn: 'Grinding; key to the occlusion', mesh: 'first molar tooth' },
  M2: { name: 'Second molar', roots: { U: '3', L: '2' }, cusps: { U: '3–4', L: '4' }, erupt: { U: '12–13 yr', L: '11–13 yr' }, prim: { erupt: { U: '25–33 mo', L: '23–31 mo' } }, fn: 'Grinding', mesh: 'second molar tooth' },
  M3: { name: 'Third molar (wisdom tooth)', roots: { U: '1–3, often fused', L: '2, often fused or curved' }, cusps: 'Variable (3–5)', erupt: { U: '17–21 yr', L: '17–21 yr' }, fn: 'Grinding; frequently impacted', mesh: null },
};
const ORDER = ['M3', 'M2', 'M1', 'P2', 'P1', 'C', 'I2', 'I1'];
const PRIM_ORDER = ['M2', 'M1', 'C', 'I2', 'I1'];
const PRIM_NAMES = { M2: 'Second molar (primary)', M1: 'First molar (primary)', C: 'Canine (primary)', I2: 'Lateral incisor (primary)', I1: 'Central incisor (primary)' };

function permanentTeeth() {
  const list = [];
  // Universal 1–16 upper right → upper left, 17–32 lower left → lower right
  ORDER.forEach((t, i) => list.push({ arch: 'U', side: 'R', type: t, pos: 8 - i, uni: i + 1, fdi: 10 + (8 - i), palmer: '⏌' + (8 - i) }));
  [...ORDER].reverse().forEach((t, i) => list.push({ arch: 'U', side: 'L', type: t, pos: i + 1, uni: 9 + i, fdi: 21 + i, palmer: '⎿' + (i + 1) }));
  ORDER.forEach((t, i) => list.push({ arch: 'L', side: 'L', type: t, pos: 8 - i, uni: 17 + i, fdi: 30 + (8 - i), palmer: '⎾' + (8 - i) }));
  [...ORDER].reverse().forEach((t, i) => list.push({ arch: 'L', side: 'R', type: t, pos: i + 1, uni: 25 + i, fdi: 41 + i, palmer: '⏋' + (i + 1) }));
  return list;
}
function primaryTeeth() {
  const L = 'ABCDEFGHIJKLMNOPQRST'.split('');
  const list = [];
  PRIM_ORDER.forEach((t, i) => list.push({ arch: 'U', side: 'R', type: t, pos: 5 - i, uni: L[i], fdi: 50 + (5 - i) }));
  [...PRIM_ORDER].reverse().forEach((t, i) => list.push({ arch: 'U', side: 'L', type: t, pos: i + 1, uni: L[5 + i], fdi: 61 + i }));
  PRIM_ORDER.forEach((t, i) => list.push({ arch: 'L', side: 'L', type: t, pos: 5 - i, uni: L[10 + i], fdi: 70 + (5 - i) }));
  [...PRIM_ORDER].reverse().forEach((t, i) => list.push({ arch: 'L', side: 'R', type: t, pos: i + 1, uni: L[15 + i], fdi: 81 + i }));
  return list;
}
// occlusal outline of a tooth type (in local coords; x = mesiodistal, y = buccolingual)
function toothShape(type, arch, s) {
  const dims = { I1: [U(arch, 8.6, 5.2), U(arch, 7, 6)], I2: [U(arch, 6.6, 5.8), U(arch, 6, 6.2)], C: [U(arch, 7.6, 6.8), U(arch, 8, 7.6)], P1: [U(arch, 7, 7.0), U(arch, 9, 7.6)], P2: [U(arch, 6.8, 7.2), U(arch, 9, 8)], M1: [U(arch, 10, 11), U(arch, 11, 10.4)], M2: [U(arch, 9, 10), U(arch, 10.5, 9.8)], M3: [U(arch, 8.5, 9.5), U(arch, 10, 9.5)] }[type];
  return { w: dims[0] * s, h: dims[1] * s };
  function U(a, u, l) { return a === 'U' ? u : l; }
}

function drawToothChart(svg, teeth, primary, onPick) {
  const NS = 'http://www.w3.org/2000/svg';
  svg.textContent = '';
  const W = 900, Hh = 760;
  svg.setAttribute('viewBox', `0 0 ${W} ${Hh}`);
  const cx = W / 2;
  const defs = document.createElementNS(NS, 'defs');
  defs.innerHTML = `<radialGradient id="enamel" cx="40%" cy="35%" r="75%"><stop offset="0" stop-color="#ffffff"/><stop offset=".55" stop-color="#f1ece0"/><stop offset="1" stop-color="#c9bea7"/></radialGradient>
    <radialGradient id="gum" cx="50%" cy="50%" r="60%"><stop offset="0" stop-color="#e79ca0"/><stop offset="1" stop-color="#b8606a"/></radialGradient>`;
  svg.append(defs);
  const g0 = document.createElementNS(NS, 'g'); svg.append(g0);
  const arch = (a) => {
    const list = teeth.filter(t => t.arch === a);
    // parabolic arch: place teeth along a curve by cumulative mesiodistal width
    const scale = primary ? 6.2 : 4.6;
    const items = [];
    for (const side of ['R', 'L']) {
      const arr = list.filter(t => t.side === side).sort((p, q) => p.pos - q.pos);
      let acc = 0;
      for (const t of arr) { const d = toothShape(t.type, a, scale); items.push({ t, d, s: acc + d.w / 2, side }); acc += d.w + 3; }
    }
    const R0 = primary ? 190 : 250;
    const y0 = a === 'U' ? 120 : Hh - 120;
    const dir = a === 'U' ? 1 : -1;
    // gum horseshoe
    const gum = document.createElementNS(NS, 'path');
    let dpath = '';
    const curvePt = (sArc, off = 0) => {
      // arc length param along a half-ellipse; s in px from midline
      const L = Math.PI * (R0 * 0.95);
      const th = Math.min(Math.PI / 2 * 1.08, sArc / L * Math.PI);
      const ex = (R0 + off) * Math.sin(th), ey = (R0 * 1.2 + off) * (1 - Math.cos(th));
      return { th, ex, ey };
    };
    const outline = [];
    const sMax = Math.max(...items.map(it => it.s + it.d.w / 2)) + 8;
    for (let k = -60; k <= 60; k++) { const sArc = Math.abs(k) / 60 * sMax; const p = curvePt(sArc, 30); outline.push([cx + Math.sign(k) * p.ex, y0 + dir * p.ey]); }
    const inner = [];
    for (let k = 60; k >= -60; k--) { const sArc = Math.abs(k) / 60 * sMax; const p = curvePt(sArc, -34); inner.push([cx + Math.sign(k) * Math.max(0, p.ex), y0 + dir * p.ey]); }
    dpath = 'M' + outline.map(p => p.join(',')).join(' L') + ' L' + inner.map(p => p.join(',')).join(' L') + 'Z';
    gum.setAttribute('d', dpath); gum.setAttribute('fill', 'url(#gum)'); gum.setAttribute('stroke', '#8e4652'); gum.setAttribute('stroke-width', '1.5'); gum.setAttribute('stroke-linejoin', 'round');
    g0.append(gum);
    for (const it of items) {
      const { th, ex, ey } = curvePt(it.s);
      const sx = it.side === 'R' ? -1 : 1; // patient right on viewer's left
      const x = cx + sx * ex, y = y0 + dir * ey;
      const rot = (sx * th * 180 / Math.PI) * dir;
      const g = document.createElementNS(NS, 'g');
      g.setAttribute('class', 'tooth'); g.setAttribute('transform', `translate(${x},${y}) rotate(${rot})`);
      g.setAttribute('tabindex', '0'); g.setAttribute('role', 'button');
      g.setAttribute('aria-label', `${it.t.uni}: ${TOOTH_TYPES[it.t.type].name}`);
      const { w, h } = it.d;
      const p = document.createElementNS(NS, 'path'); p.setAttribute('class', 'crown');
      const r = Math.min(w, h) * .38;
      const isAnt = it.t.type.startsWith('I') || it.t.type === 'C';
      const d = isAnt
        ? `M${-w / 2},${-h * .15} Q${-w / 2},${-h / 2} 0,${-h / 2} Q${w / 2},${-h / 2} ${w / 2},${-h * .15} Q${w * .3},${h / 2} 0,${h / 2} Q${-w * .3},${h / 2} ${-w / 2},${-h * .15}Z`
        : `M${-w / 2 + r},${-h / 2} H${w / 2 - r} Q${w / 2},${-h / 2} ${w / 2},${-h / 2 + r} V${h / 2 - r} Q${w / 2},${h / 2} ${w / 2 - r},${h / 2} H${-w / 2 + r} Q${-w / 2},${h / 2} ${-w / 2},${h / 2 - r} V${-h / 2 + r} Q${-w / 2},${-h / 2} ${-w / 2 + r},${-h / 2}Z`;
      p.setAttribute('d', d); p.setAttribute('fill', 'url(#enamel)'); p.setAttribute('stroke', '#8c8068'); p.setAttribute('stroke-width', '1.2');
      g.append(p);
      // occlusal anatomy: fissures and cusps
      const fiss = document.createElementNS(NS, 'path'); fiss.setAttribute('fill', 'none'); fiss.setAttribute('stroke', '#a89b80'); fiss.setAttribute('stroke-width', '1.1');
      let fd = '';
      const T = it.t.type;
      if (T === 'C') fd = `M0,${-h * .3} L0,${h * .2}`;
      else if (T.startsWith('I')) fd = `M${-w * .35},${-h * .05} Q0,${-h * .14} ${w * .35},${-h * .05}`;
      else if (T.startsWith('P')) fd = `M${-w * .3},0 L${w * .3},0`;
      else fd = `M${-w * .32},${-h * .05} L${-w * .05},${h * .02} L${w * .1},${-h * .08} L${w * .32},0 M${-w * .05},${h * .02} L${-w * .02},${h * .3} M${w * .1},${-h * .08} L${w * .12},${-h * .32}`;
      fiss.setAttribute('d', fd); g.append(fiss);
      const num = document.createElementNS(NS, 'text');
      num.setAttribute('x', 0); num.setAttribute('y', dir * (h / 2 + 18) + 4); num.setAttribute('text-anchor', 'middle');
      num.setAttribute('transform', `rotate(${-rot} 0 ${dir * (h / 2 + 18)})`);
      num.setAttribute('style', 'font: 600 12px "IBM Plex Mono", monospace; fill: #e6ecef');
      num.textContent = it.t.uni;
      g.append(num);
      g.addEventListener('click', () => onPick(it.t, g));
      g.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPick(it.t, g); } });
      g0.append(g);
    }
  };
  arch('U'); arch('L');
  const lab = (x, y, t, a = 'middle') => { const e = document.createElementNS(NS, 'text'); e.setAttribute('x', x); e.setAttribute('y', y); e.setAttribute('text-anchor', a); e.setAttribute('style', 'font: 600 11px "IBM Plex Sans", sans-serif; letter-spacing: .1em; fill: rgba(230,236,240,.65)'); e.textContent = t; svg.append(e); };
  lab(cx, 40, 'MAXILLARY ARCH (UPPER)'); lab(cx, Hh - 28, 'MANDIBULAR ARCH (LOWER)');
  lab(36, Hh / 2 + 4, "PATIENT'S RIGHT", 'start'); lab(W - 36, Hh / 2 + 4, "PATIENT'S LEFT", 'end');
  lab(cx, Hh / 2 - 8, 'palate · tongue', 'middle');
}

function drawMolarSection(F) {
  const { ctx, W, H } = F;
  ctx.fillStyle = '#05080b'; ctx.fillRect(0, 0, W, H);
  const cx = 470;
  // geometry (lower first molar, mesiodistal section): crown top ~ y 120, CEJ ~ 300, apex ~ 640
  const crownTop = 118, cej = 300, apex = 640, alvCrest = 330;
  const crown = (c) => {
    c.moveTo(cx - 150, cej);
    c.bezierCurveTo(cx - 175, 240, cx - 168, 170, cx - 140, 140);
    c.quadraticCurveTo(cx - 118, crownTop - 10, cx - 92, 132); // mesial cusp
    c.quadraticCurveTo(cx - 58, 160, cx - 28, 140);
    c.quadraticCurveTo(cx - 2, crownTop - 8, cx + 24, 136);   // central
    c.quadraticCurveTo(cx + 56, 160, cx + 86, 134);
    c.quadraticCurveTo(cx + 114, crownTop - 6, cx + 140, 140); // distal cusp
    c.bezierCurveTo(cx + 168, 170, cx + 176, 240, cx + 150, cej);
  };
  const tooth = (c) => {
    crown(c);
    // distal root
    c.bezierCurveTo(cx + 150, 420, cx + 140, 560, cx + 112, apex);
    c.quadraticCurveTo(cx + 92, apex + 16, cx + 74, apex - 4);
    c.bezierCurveTo(cx + 60, 540, cx + 40, 420, cx + 4, 392);
    // furcation
    c.quadraticCurveTo(cx - 12, 378, cx - 28, 392);
    // mesial root
    c.bezierCurveTo(cx - 60, 430, cx - 80, 540, cx - 92, apex);
    c.quadraticCurveTo(cx - 112, apex + 18, cx - 130, apex - 2);
    c.bezierCurveTo(cx - 146, 560, cx - 156, 420, cx - 150, cej);
    c.closePath();
  };
  // alveolar bone (cancellous) with lamina dura & cortical plates
  const bone = (c) => { c.moveTo(60, alvCrest + 30); c.bezierCurveTo(200, alvCrest + 10, cx - 210, alvCrest - 6, cx - 176, alvCrest); c.lineTo(cx - 176, H - 40); c.lineTo(60, H - 40); c.closePath(); c.moveTo(cx + 176, alvCrest); c.bezierCurveTo(cx + 230, alvCrest - 6, W - 200, alvCrest + 10, W - 60, alvCrest + 30); c.lineTo(W - 60, H - 40); c.lineTo(cx + 176, H - 40); c.closePath(); c.moveTo(cx - 176, 470); c.lineTo(cx + 176, 470); c.lineTo(cx + 176, H - 40); c.lineTo(cx - 176, H - 40); c.closePath(); };
  shade(ctx, W, H, (c) => { c.rect(60, alvCrest - 10, W - 120, H - alvCrest - 30); }, (x, y) => {
    // trabecular bone: thin struts (ridges of a noise field) around marrow spaces
    const t = Math.abs(fbm(x / 7, y / 7) - .5) * 2, t2 = Math.abs(vnoise(x / 3.2 + 9, y / 3.2) - .5) * 2;
    if (t < .2 || t2 < .1) { const c = mix([226, 212, 182], [246, 238, 216], vnoise(x / 2, y / 2)); return rgb(c[0], c[1], c[2]); }
    const c = mix([150, 58, 52], [196, 112, 86], vnoise(x / 4, y / 4)); return rgb(c[0], c[1], c[2]);
  }, 1, alvCrest - 10, H - 40);
  // mandibular canal with inferior alveolar neurovascular bundle
  const canalY = H - 110;
  ctx.beginPath(); ctx.ellipse(cx + 10, canalY, 300, 22, 0, 0, TAU); ctx.fillStyle = '#2a1a1a'; ctx.fill(); ctx.strokeStyle = '#efe4c8'; ctx.lineWidth = 3; ctx.stroke();
  tube(ctx, curve(t => [t, canalY - 6], cx - 290, cx + 300), 9, '#c42a25', '#6d1210');
  tube(ctx, curve(t => [t, canalY + 8], cx - 290, cx + 300), 11, '#3554b0', '#1b2c66');
  tube(ctx, curve(t => [t, canalY + 1], cx - 290, cx + 300), 7, '#e9c94a', '#8a6c12');
  // PDL space (dark band) + lamina dura (white line) around roots
  ctx.save(); ctx.beginPath(); ctx.rect(0, alvCrest - 4, W, H); ctx.clip();
  ctx.lineJoin = 'round';
  ctx.beginPath(); tooth(ctx); ctx.lineWidth = 22; ctx.strokeStyle = '#f3ead2'; ctx.stroke(); // lamina dura
  ctx.beginPath(); tooth(ctx); ctx.lineWidth = 12; ctx.strokeStyle = '#4a2c2c'; ctx.stroke(); // PDL
  // PDL fibres
  ctx.strokeStyle = 'rgba(230,200,190,.55)'; ctx.lineWidth = 1;
  for (let y = alvCrest + 8; y < apex; y += 7) for (const sx of [-1, 1]) { ctx.beginPath(); ctx.moveTo(cx + sx * (150 - (y - cej) * .1) + sx * 2, y); ctx.lineTo(cx + sx * (150 - (y - cej) * .1) + sx * 9, y - 4); ctx.stroke(); }
  ctx.restore();
  // dentin (tubules)
  shade(ctx, W, H, tooth, (x, y) => {
    const a = Math.atan2(y - 330, x - cx);
    const tub = Math.sin(a * 140 + fbm(x / 30, y / 30) * 6) * .5 + .5;
    const c = mix([236, 214, 160], [246, 230, 186], tub * .6 + .2 * fbm(x / 6, y / 6)); return rgb(c[0], c[1], c[2]);
  }, 1);
  // cementum on roots
  ctx.save(); ctx.beginPath(); ctx.rect(0, cej, W, H); ctx.clip();
  ctx.beginPath(); tooth(ctx); ctx.lineWidth = 5; ctx.strokeStyle = '#d8c287'; ctx.stroke(); ctx.restore();
  // enamel cap (prisms)
  shade(ctx, W, H, (c) => { crown(c); c.lineTo(cx + 132, cej - 6); c.bezierCurveTo(cx + 150, 250, cx + 140, 190, cx + 118, 172); c.quadraticCurveTo(cx + 40, 196, cx - 4, 176); c.quadraticCurveTo(cx - 60, 200, cx - 118, 172); c.bezierCurveTo(cx - 140, 190, cx - 152, 250, cx - 132, cej - 6); c.closePath(); }, (x, y) => {
    const a = Math.atan2(y - 360, x - cx);
    const pr = Math.sin(a * 220) * .5 + .5;
    const c = mix([238, 240, 236], [255, 255, 252], pr * .5 + fbm(x / 5, y / 5) * .5); return rgb(c[0], c[1], c[2]);
  }, 1);
  // pulp chamber, horns and canals
  const pulp = (c) => {
    c.moveTo(cx - 92, 250); c.quadraticCurveTo(cx - 98, 196, cx - 84, 196); c.quadraticCurveTo(cx - 60, 228, cx - 8, 224);
    c.quadraticCurveTo(cx + 54, 226, cx + 80, 198); c.quadraticCurveTo(cx + 96, 198, cx + 92, 252);
    c.quadraticCurveTo(cx + 88, 300, cx + 70, 320);
    c.bezierCurveTo(cx + 92, 420, cx + 98, 560, cx + 94, apex - 6); c.lineTo(cx + 88, apex - 6); c.bezierCurveTo(cx + 84, 540, cx + 70, 420, cx + 50, 330);
    c.quadraticCurveTo(cx, 320, cx - 50, 330);
    c.bezierCurveTo(cx - 68, 420, cx - 92, 540, cx - 106, apex - 6); c.lineTo(cx - 112, apex - 6); c.bezierCurveTo(cx - 108, 560, cx - 96, 420, cx - 74, 320);
    c.quadraticCurveTo(cx - 90, 300, cx - 92, 250); c.closePath();
  };
  shade(ctx, W, H, pulp, (x, y) => { const c = mix([214, 104, 112], [238, 150, 150], fbm(x / 10, y / 10)); return rgb(c[0], c[1], c[2]); }, 1);
  // pulp vessels & nerve into the apices
  for (const [rx, ax] of [[-100, cx - 109], [92, cx + 91]]) {
    tube(ctx, curve(t => [ax + Math.sin(t / 40) * 2, t], 300, apex + 60), 2.4, '#c42a25');
    tube(ctx, curve(t => [ax + 3 + Math.sin(t / 36) * 2, t], 300, apex + 60), 2.4, '#e9c94a');
    void rx;
  }
  tube(ctx, [[cx - 109, apex + 60], [cx - 116, canalY - 8]], 3, '#c42a25'); tube(ctx, [[cx + 91, apex + 60], [cx + 96, canalY - 8]], 3, '#c42a25');
  tube(ctx, [[cx - 106, apex + 60], [cx - 104, canalY]], 2.5, '#e9c94a'); tube(ctx, [[cx + 94, apex + 60], [cx + 100, canalY]], 2.5, '#e9c94a');
  // gingiva over the crest up to the CEJ with sulcus
  const ging = (side) => (c) => {
    const s = side; const ox = cx + s * 152;
    c.moveTo(ox + s * 2, cej - 20); // free gingival margin
    c.quadraticCurveTo(ox + s * 30, cej - 30, ox + s * 50, cej + 6);
    c.bezierCurveTo(ox + s * 120, alvCrest + 10, ox + s * 200, alvCrest + 40, ox + s * 330, alvCrest + 60);
    c.lineTo(ox + s * 330, alvCrest + 4); c.bezierCurveTo(ox + s * 200, alvCrest - 14, ox + s * 60, alvCrest - 12, ox + s * 24, alvCrest - 4);
    c.lineTo(ox + s * 6, cej + 18); c.closePath();
  };
  for (const s of [-1, 1]) shade(ctx, W, H, ging(s), (x, y) => { const c = mix([226, 124, 130], [242, 160, 160], fbm(x / 8, y / 8)); return rgb(c[0], c[1], c[2]); }, 1);
  // sulcus line
  ctx.strokeStyle = '#3c1d20'; ctx.lineWidth = 1.6;
  for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(cx + s * 154, cej - 18); ctx.lineTo(cx + s * 151, cej + 4); ctx.stroke(); }
  // CEJ markers
  ctx.strokeStyle = 'rgba(255,255,255,.6)'; ctx.setLineDash([3, 3]); ctx.beginPath(); ctx.moveTo(cx - 190, cej); ctx.lineTo(cx + 190, cej); ctx.stroke(); ctx.setLineDash([]);
  // outlines
  ctx.lineWidth = 1.2; ctx.strokeStyle = 'rgba(60,40,20,.6)'; ctx.beginPath(); tooth(ctx); ctx.stroke(); ctx.beginPath(); pulp(ctx); ctx.stroke();
  // zone brackets on the right
  const br = (y0, y1, t) => { const x = 810; ctx.strokeStyle = 'rgba(230,236,240,.55)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x - 6, y0); ctx.lineTo(x, y0); ctx.lineTo(x, y1); ctx.lineTo(x - 6, y1); ctx.stroke(); ctx.save(); ctx.translate(x + 16, (y0 + y1) / 2); ctx.rotate(Math.PI / 2); ctx.fillStyle = 'rgba(230,236,240,.75)'; ctx.font = '600 11px "IBM Plex Sans", sans-serif'; ctx.textAlign = 'center'; ctx.fillText(t, 0, 0); ctx.restore(); };
  br(crownTop, cej, 'ANATOMICAL CROWN'); br(cej, apex + 10, 'ROOT');
  return { cx, cej, apex, alvCrest, canalY, crownTop };
}
const MOLAR_ITEMS = (g) => [
  { name: 'Enamel', at: [g.cx - 120, 150], label: [70, 110], desc: '96% hydroxyapatite in rod-like prisms; the hardest tissue in the body. Acellular, so it cannot regenerate.' },
  { name: 'Cusp tip', at: [g.cx + 114, 116], label: [880, 96], desc: 'Lower first molars usually have five cusps: mesiobuccal, distobuccal, distal, mesiolingual and distolingual.' },
  { name: 'Dentin', at: [g.cx - 132, 260], label: [70, 236], desc: '70% mineral, permeated by dentinal tubules containing odontoblast processes; transmits stimuli to the pulp, causing sensitivity.' },
  { name: 'Pulp horn', at: [g.cx - 84, 204], label: [70, 170], desc: 'Extension of the pulp chamber under each cusp; at risk during deep cavity preparation.' },
  { name: 'Pulp chamber', at: [g.cx + 10, 270], label: [880, 200], desc: 'Loose connective tissue with odontoblasts, fibroblasts, vessels and nerves within the crown.' },
  { name: 'Root canal', at: [g.cx + 92, 470], label: [880, 470], desc: 'Pulp canal running through each root; lower first molars have two roots and usually three canals.' },
  { name: 'Apical foramen', at: [g.cx - 109, g.apex - 4], label: [70, 640], desc: 'Opening at the root apex where the pulpal artery, vein and nerve enter.' },
  { name: 'Cementum', at: [g.cx + 148, 380], label: [880, 384], desc: 'Thin bone-like layer covering the root; anchors periodontal ligament fibres (Sharpey fibres).' },
  { name: 'Periodontal ligament', at: [g.cx - 158, 420], label: [70, 420], desc: 'Collagen fibres (0.15–0.38 mm wide) suspending the tooth in its socket, with proprioceptors that sense bite force.' },
  { name: 'Lamina dura (alveolar bone proper)', short: 'Lamina dura', at: [g.cx - 168, 500], label: [70, 500], desc: 'Thin compact bone lining the socket; seen as a white line on dental radiographs.' },
  { name: 'Cancellous alveolar bone', at: [180, 560], label: [70, 560], desc: 'Trabecular bone with marrow spaces supporting the sockets; resorbs after tooth loss.' },
  { name: 'Furcation', at: [g.cx - 12, 384], label: [880, 430], desc: 'Where the roots divide; bone loss here (furcation involvement) complicates periodontal disease.' },
  { name: 'Cemento-enamel junction (CEJ)', short: 'CEJ', at: [g.cx + 150, g.cej], label: [880, 300], desc: 'Junction of crown and root, the reference line for measuring periodontal attachment.' },
  { name: 'Gingival sulcus', at: [g.cx + 153, g.cej - 8], label: [880, 250], desc: '0.5–3 mm groove between tooth and free gingiva; deeper pockets indicate periodontitis.' },
  { name: 'Free gingiva', at: [g.cx + 176, g.cej - 18], label: [880, 226], desc: 'Unattached margin of gum collaring the neck of the tooth.' },
  { name: 'Attached gingiva', at: [g.cx + 260, g.alvCrest + 2], label: [880, 340], desc: 'Keratinised gum firmly bound to the alveolar bone, ending at the mucogingival junction.' },
  { name: 'Inferior alveolar artery', at: [g.cx - 200, g.canalY - 6], label: [70, 700], desc: 'Branch of the maxillary artery in the mandibular canal; gives dental branches to each root.' },
  { name: 'Inferior alveolar nerve (V3)', short: 'Inferior alveolar nerve', at: [g.cx + 220, g.canalY + 1], label: [880, 700], desc: 'Supplies all lower teeth; the target of the inferior alveolar nerve block.' },
  { name: 'Inferior alveolar vein', at: [g.cx + 40, g.canalY + 10], label: [880, 728], desc: 'Drains to the pterygoid venous plexus.' },
  { name: 'Mandibular canal', at: [g.cx - 280, g.canalY + 16], label: [70, 728], desc: 'Bony canal from the mandibular foramen to the mental foramen carrying the neurovascular bundle.' },
];

// =====================================================================
// public: views
// =====================================================================
export function initSkin(root) {
  root.textContent = '';
  const intro = document.createElement('div'); intro.className = 'plate-head';
  intro.innerHTML = `<h2>Skin and scalp, layer by layer</h2><p>Two painted cross-sections: a block of hair-bearing skin from surface to deep fascia, then a coronal cut through the vertex of the scalp down to the white matter. Hover a number or a legend entry to match them.</p>`;
  root.append(intro);
  // skin
  const a = plateShell(root, 'Skin', 'Epidermis, dermis and hypodermis with their appendages, vessels and sensory receptors. Thin (hairy) skin, as on the scalp, face and neck.', 'Structures');
  const F1 = figure(a.figWrap, 1240, 800, 'Section of hair-bearing skin');
  const g1 = drawSkin(F1); F1.commit();
  callouts(F1, SKIN_ITEMS(g1), a.legend);
  // scalp
  const b = plateShell(root, 'Scalp to cortex', 'S·C·A·L·P — Skin, Connective tissue, Aponeurosis, Loose areolar tissue, Pericranium — then the skull, meninges and brain, cut coronally near the midline.', 'Layers');
  const F2 = figure(b.figWrap, 1240, 800, 'Coronal section through the vertex');
  const g2 = drawScalp(F2); F2.commit();
  callouts(F2, SCALP_ITEMS(g2), b.legend);
  return {};
}

export function initTeeth(root, goto3D) {
  root.textContent = '';
  const intro = document.createElement('div'); intro.className = 'plate-head';
  intro.innerHTML = `<h2>Teeth</h2><p>The full adult dentition with Universal, FDI and Palmer numbers, the primary set, and a section through a lower first molar showing every tissue from enamel to the inferior alveolar bundle.</p>`;
  root.append(intro);
  // chart
  const sec = document.createElement('section'); sec.className = 'plate tooth-chart';
  const left = document.createElement('div'); left.style.minWidth = '0'; left.style.display = 'flex'; left.style.flexDirection = 'column'; left.style.gap = '10px';
  const ctl = document.createElement('div'); ctl.className = 'row wrap';
  ctl.innerHTML = `<div class="seg" role="radiogroup" aria-label="Dentition" style="width:fit-content"><button type="button" class="on" data-set="perm">Permanent (32)</button><button type="button" data-set="prim">Primary (20)</button></div>
    <button type="button" class="btn" data-3d>Open dentition in 3D</button>`;
  const fig = document.createElement('div'); fig.className = 'plate-fig';
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg'); fig.append(svg);
  left.append(ctl, fig);
  const card = document.createElement('div'); card.className = 'tooth-card';
  sec.append(left, card); root.append(sec);
  let primary = false, selEl = null;
  const show = (t, el) => {
    if (selEl) selEl.classList.remove('on'); selEl = el; el?.classList.add('on');
    const T = TOOTH_TYPES[t.type];
    const arch = t.arch === 'U' ? 'Maxillary (upper)' : 'Mandibular (lower)';
    const side = t.side === 'R' ? 'right' : 'left';
    const val = (v) => typeof v === 'object' ? v[t.arch] : v;
    const name = primary ? PRIM_NAMES[t.type] : T.name;
    const nerve = t.arch === 'U'
      ? (t.type.startsWith('I') || t.type === 'C' ? 'Anterior superior alveolar nerve (from infra-orbital, V2)' : t.type.startsWith('P') ? 'Middle superior alveolar nerve (V2)' : 'Posterior superior alveolar nerve (V2)')
      : (t.type.startsWith('I') || t.type === 'C' ? 'Incisive branch of inferior alveolar nerve (V3)' : 'Inferior alveolar nerve (V3)');
    const artery = t.arch === 'U' ? (t.type.startsWith('M') ? 'Posterior superior alveolar artery' : 'Anterior / middle superior alveolar arteries (from infra-orbital)') : 'Inferior alveolar artery (dental branches)';
    const gum = t.arch === 'U' ? (t.type.startsWith('I') || t.type === 'C' ? 'Labial: superior alveolar & infra-orbital; palatal: nasopalatine' : 'Buccal: posterior/middle superior alveolar; palatal: greater palatine') : (t.type.startsWith('I') || t.type === 'C' || t.type === 'P1' ? 'Labial: mental nerve; lingual: lingual nerve' : 'Buccal: buccal nerve; lingual: lingual nerve');
    const mesh = T.mesh && !primary ? `${t.arch === 'U' ? 'Upper' : 'Lower'} ${T.mesh}` : null;
    card.innerHTML = `<p class="eyebrow">${arch} · patient's ${side}</p><h3>${name}</h3>
      <div class="num-sys"><span class="pill">Universal <b>&nbsp;${t.uni}</b></span><span class="pill">FDI <b>&nbsp;${t.fdi}</b></span>${t.palmer ? `<span class="pill">Palmer <b>&nbsp;${t.palmer}</b></span>` : ''}</div>
      <dl class="kv">
        <dt>Erupts</dt><dd>${primary ? (T.prim ? val(T.prim.erupt) : '—') : val(T.erupt)}</dd>
        <dt>Roots</dt><dd>${primary && t.type.startsWith('M') ? (t.arch === 'U' ? '3, widely splayed' : '2, widely splayed') : val(T.roots)}</dd>
        <dt>Cusps</dt><dd>${val(T.cusps)}</dd>
        <dt>Function</dt><dd>${T.fn}</dd>
        <dt>Pulp nerve</dt><dd>${nerve}</dd>
        <dt>Gingiva</dt><dd>${gum}</dd>
        <dt>Blood supply</dt><dd>${artery}</dd>
      </dl>
      ${mesh ? `<button type="button" class="btn primary" data-mesh="${mesh}">Show this tooth in 3D</button>` : primary ? '<p class="muted small">Primary teeth are shown as a chart only; the 3D model is an adult.</p>' : '<p class="muted small">Third molars are absent from the 3D model (as in many adults).</p>'}`;
    card.querySelector('[data-mesh]')?.addEventListener('click', (e) => goto3D({ preset: 'teeth', names: [e.target.dataset.mesh], side: t.side }));
  };
  const render = () => {
    const teeth = primary ? primaryTeeth() : permanentTeeth();
    drawToothChart(svg, teeth, primary, show);
    const first = teeth.find(t => t.type === 'M1' && t.arch === 'L' && t.side === 'R') || teeth[0];
    show(first, null);
  };
  ctl.querySelector('.seg').addEventListener('click', e => { const b = e.target.closest('[data-set]'); if (!b) return; primary = b.dataset.set === 'prim'; ctl.querySelectorAll('.seg button').forEach(x => x.classList.toggle('on', x === b)); render(); });
  ctl.querySelector('[data-3d]').addEventListener('click', () => goto3D({ preset: 'teeth' }));
  render();
  // molar section
  const m = plateShell(root, 'Section through a lower first molar', 'Mesiodistal cut showing crown, two roots and the supporting periodontium, with the inferior alveolar neurovascular bundle in the mandibular canal below.', 'Structures');
  const F = figure(m.figWrap, 960, 780, 'Lower first molar · mesiodistal section');
  const g = drawMolarSection(F); F.commit();
  callouts(F, MOLAR_ITEMS(g), m.legend);
  return {};
}
