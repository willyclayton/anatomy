// Atlas-style label layout: two aligned columns either side of the subject,
// leader lines with an elbow, overlap-free vertical spacing.
let measureCtx = null;
function textWidth(t, size) {
  if (!measureCtx) measureCtx = document.createElement('canvas').getContext('2d');
  measureCtx.font = `500 ${size}px "IBM Plex Sans Condensed", "Arial Narrow", system-ui, sans-serif`;
  return measureCtx.measureText(t).width * 1.04 + 6;
}

export function layoutLabels(items, W, H, opts = {}) {
  const gap = opts.gap || 17, margin = opts.margin || 10, top = opts.top || 14, bottom = opts.bottom || 40;
  const narrow = W < 600;
  const size = narrow ? 11 : 12.5;
  const cap = Math.max(1, Math.floor((H - top - bottom) / gap));
  const chosen = items.slice(0, Math.min(narrow ? Math.min(12, opts.max || 12) : (opts.max || 24), cap * 2))
    .map(it => narrow && it.text.length > 22 ? { ...it, text: it.text.slice(0, 21).trimEnd() + '…' } : it);
  if (!chosen.length) return [];
  // subject extent
  let minX = Infinity, maxX = -Infinity;
  for (const it of chosen) { minX = Math.min(minX, it.ax); maxX = Math.max(maxX, it.ax); }
  const mid = opts.mid != null ? opts.mid : (minX + maxX) / 2;
  let left = [], right = [];
  for (const it of chosen) (it.ax < mid ? left : right).push(it);
  // rebalance to capacity
  const byWeight = (a, b) => b.weight - a.weight;
  while (left.length > cap && right.length < cap) { left.sort(byWeight); right.push(left.pop()); }
  while (right.length > cap && left.length < cap) { right.sort(byWeight); left.push(right.pop()); }
  left.sort(byWeight); right.sort(byWeight);
  left = left.slice(0, cap); right = right.slice(0, cap);

  const place = (arr, side) => {
    if (!arr.length) return [];
    arr.forEach(it => { it.w = textWidth(it.text, size); });
    const maxW = Math.max(...arr.map(i => i.w));
    let col;
    const ext = opts.extent;
    if (side === 'L') {
      const edge = ext ? ext[0] : Math.min(...arr.map(i => i.ax));
      col = Math.max(margin + maxW, Math.min(edge - 36, W * 0.42));
      if (W < 600) col = margin + maxW;
    } else {
      const edge = ext ? ext[1] : Math.max(...arr.map(i => i.ax));
      col = Math.min(W - margin - maxW, Math.max(edge + 36, W * 0.58));
      if (W < 600) col = W - margin - maxW;
    }
    arr.sort((a, b) => a.ay - b.ay);
    const ys = arr.map(it => Math.min(H - bottom, Math.max(top, it.ay)));
    for (let i = 1; i < ys.length; i++) ys[i] = Math.max(ys[i], ys[i - 1] + gap);
    if (ys[ys.length - 1] > H - bottom) {
      ys[ys.length - 1] = H - bottom;
      for (let i = ys.length - 2; i >= 0; i--) ys[i] = Math.min(ys[i], ys[i + 1] - gap);
    }
    return arr.map((it, i) => ({ ...it, side, y: ys[i], col, size }));
  };
  return [...place(left, 'L'), ...place(right, 'R')];
}

export function renderLabels(svg, placed, selectedId, onClick) {
  const NS = 'http://www.w3.org/2000/svg';
  svg.textContent = '';
  const frag = document.createDocumentFragment();
  for (const p of placed) {
    const g = document.createElementNS(NS, 'g');
    g.setAttribute('class', 'lbl' + (p.id === selectedId ? ' sel' : ''));
    g.dataset.id = p.id;
    const ty = p.y + p.size * 0.35;
    const tx = p.side === 'L' ? p.col : p.col;
    const x1 = p.side === 'L' ? p.col + 4 : p.col - 4;
    const x2 = p.side === 'L' ? p.col + 14 : p.col - 14;
    const pl = document.createElementNS(NS, 'polyline');
    pl.setAttribute('points', `${x1},${p.y} ${x2},${p.y} ${p.ax},${p.ay}`);
    const c = document.createElementNS(NS, 'circle');
    c.setAttribute('cx', p.ax); c.setAttribute('cy', p.ay); c.setAttribute('r', 2.3);
    const t = document.createElementNS(NS, 'text');
    t.setAttribute('x', tx); t.setAttribute('y', ty);
    t.setAttribute('text-anchor', p.side === 'L' ? 'end' : 'start');
    t.style.fontSize = p.size + 'px';
    t.textContent = p.text;
    // generous hit area
    const hit = document.createElementNS(NS, 'rect');
    hit.setAttribute('x', p.side === 'L' ? p.col - p.w - 4 : p.col - 2);
    hit.setAttribute('y', p.y - 9); hit.setAttribute('width', p.w + 8); hit.setAttribute('height', 18);
    hit.setAttribute('fill', 'transparent');
    g.append(hit, pl, c, t);
    if (onClick) g.addEventListener('click', (e) => { e.stopPropagation(); onClick(p.id); });
    frag.append(g);
  }
  svg.append(frag);
}
