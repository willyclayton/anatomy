// App controller: one 3D stage, five modes (Anatomy, MRI, Layers, Teeth, Branches),
// desktop side panels / phone bottom tab bar + slide-up sheets.
import * as THREE from 'three';
import { Engine, PRESETS, shared } from './engine.js';
import { LAYERS, LAYER, descriptionHTML } from './data.js';
import { TREES, renderTree, descendants } from './branches.js';
import { toothInfo, toothNumber } from './teeth.js';

const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const esc = (s) => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const isMobile = () => window.matchMedia('(max-width: 900px)').matches;
const MODES = [
  { id: 'anatomy', name: 'Anatomy', icon: 'i-anatomy', title: 'Dissection', sub: '1,188 labeled structures' },
  { id: 'mri', name: 'MRI', icon: 'i-mri', title: 'MRI in 3D', sub: 'Synthetic scan on a cutting plane' },
  { id: 'layers', name: 'Layers', icon: 'i-layers', title: 'Skin & scalp layers', sub: '3D tissue blocks' },
  { id: 'teeth', name: 'Teeth', icon: 'i-teeth', title: 'Teeth', sub: '28 teeth · molar cut-away' },
  { id: 'branches', name: 'Branches', icon: 'i-branches', title: 'Branches', sub: 'Arteries, nerves and veins' },
];
const ALIAS = { dissection: 'anatomy', skin: 'layers', scalp: 'layers' };
const state = { mode: null, anatomySnap: null, clip: { axis: 'none', pos: 0, flip: false }, scope: 'all', spec: 'skin', teethView: 'arch', numSys: 'uni', tree: 'arteries', mriCtx: 'skin', firstAnatomy: true };
let E, sections = null, specMod = null;
const specimens = {};
let treeView = null, treeNode = null, branchSet = null;

// ---------- nav ----------
function buildNav() {
  const html = MODES.map(m => `<button type="button" class="mode-btn" data-mode="${m.id}"><svg aria-hidden="true"><use href="#${m.icon}"/></svg><span>${m.name}</span></button>`).join('');
  $('#modes-top').innerHTML = html; $('#modes-bottom').innerHTML = html;
  for (const nav of [$('#modes-top'), $('#modes-bottom')]) nav.addEventListener('click', e => { const b = e.target.closest('[data-mode]'); if (b) location.hash = b.dataset.mode; });
}
function openSheet(id) { closeSheets(); $(id).classList.add('open'); $('#scrim').hidden = false; }
function closeSheets() { $$('.panel.open').forEach(p => p.classList.remove('open')); $('#scrim').hidden = true; }

// ---------- boot ----------
async function boot() {
  buildNav();
  E = new Engine($('#stage'));
  E.labelSvg = $('#labels');
  const bar = $('#loading .bar i');
  try {
    await E.init(p => bar.style.width = (p * 100).toFixed(0) + '%');
  } catch (err) {
    $('#loading').classList.add('err'); $('#loading p').textContent = 'The model could not load: ' + err.message + '. Reload the page to try again.';
    throw err;
  }
  $('#loading').hidden = true;
  $('#q-shadows').checked = E.renderer.shadowMap.enabled; $('#q-ao').checked = E.aoOn;
  wireAnatomyPane(); wireDisplay(); wireSearch(); wireMriPane(); wireLayersPane(); wireTeethPane(); wireBranchesPane();
  E.on('select', onSelect);
  E.on('hover', onHover);
  E.on('visibility', () => { updateLayerUI(); updateHidden(); });
  $('#open-tools').addEventListener('click', () => openSheet('#panel-tools'));
  $$('[data-close]').forEach(b => b.addEventListener('click', closeSheets));
  $('#scrim').addEventListener('click', closeSheets);
  document.addEventListener('keydown', e => { if (e.key === 'Escape') { closeSheets(); $('#searchbox').classList.remove('open'); } });
  window.addEventListener('hashchange', route);
  window.__atlas = E;
  await route();
}

async function route() {
  let raw = (location.hash || '').slice(1);
  const m = raw.match(/^mri-(\d+)$/);
  let mode = ALIAS[raw] || raw.split('-')[0];
  if (!MODES.some(x => x.id === mode)) mode = 'anatomy';
  await setMode(mode);
  if (m && sections) { const id = +m[1]; E.select(id, { reveal: false }); sectionsShow(id); }
}

async function setMode(mode) {
  if (state.mode === mode) return;
  const prev = state.mode;
  if (prev === 'anatomy') state.anatomySnap = { layers: JSON.parse(JSON.stringify(E.layerState)), hidden: [...E.hidden] };
  if (prev === 'mri' && sections) sections.setActive(false);
  state.mode = mode;
  closeSheets();
  E.select(-1);
  E.override.clear(); E.labelText = null; E.setClipPlane(null);
  const M = MODES.find(x => x.id === mode);
  $$('.mode-btn').forEach(b => b.setAttribute('aria-current', b.dataset.mode === mode ? 'page' : 'false'));
  $$('.pane').forEach(p => p.hidden = p.dataset.pane !== mode);
  $('#tools-title').textContent = M.title; $('#mode-sub').textContent = M.sub;
  $('#scope-row').hidden = mode !== 'anatomy';
  $('#hud').hidden = mode !== 'mri';
  document.title = M.id === 'anatomy' ? 'Head and Neck Atlas' : `${M.name} · Head and Neck Atlas`;
  try { localStorage.setItem('hna-mode', mode); } catch (e) { /* storage unavailable */ }
  if (mode === 'anatomy') enterAnatomy();
  if (mode === 'mri') await enterMri();
  if (mode === 'layers') await showSpecimen(state.spec);
  if (mode === 'teeth') await applyTeeth();
  if (mode === 'branches') applyTree();
  renderInfo(-1);
}

// ---------- anatomy ----------
function enterAnatomy() {
  E.showGroups(['anatomy']);
  if (state.anatomySnap) {
    for (const k of Object.keys(E.layerState)) E.layerState[k] = { ...state.anatomySnap.layers[k] };
    E.hidden = new Set(state.anatomySnap.hidden); E.refreshVisibility();
  } else { E.applyPreset('superficial'); markPreset('superficial'); }
  E.labelScope = (it) => it.kind === 'anatomy' && (state.scope === 'all' || it.layer === state.scope);
  applyClip();
  if (state.firstAnatomy) { E.setCamera('right34', false); state.firstAnatomy = false; } else E.setCamera('right34');
}
function markPreset(id) { $$('#presets .chip').forEach(c => c.classList.toggle('on', c.dataset.preset === id)); }
function wireAnatomyPane() {
  $('#presets').innerHTML = PRESETS.map(p => `<button type="button" class="chip" data-preset="${p.id}">${p.name}</button>`).join('');
  $('#presets').addEventListener('click', e => {
    const b = e.target.closest('[data-preset]'); if (!b) return;
    const p = E.applyPreset(b.dataset.preset); markPreset(p.id);
    state.scope = p.scope || 'all'; $('#labels-scope').value = state.scope;
    E.setCamera(p.cam);
  });
  $('#layers').innerHTML = LAYERS.map(l => `<li class="layer" data-layer="${l.id}"><input type="checkbox" id="ly-${l.id}" aria-label="Show ${l.name}"><span class="sw" style="background:${l.color}"></span><label for="ly-${l.id}">${l.name}<small>${(E.byLayer[l.id] || []).length}</small></label><input type="range" id="lyo-${l.id}" min="0" max="1" step="0.05" aria-label="${l.name} opacity"></li>`).join('');
  $('#layers').addEventListener('input', e => {
    const li = e.target.closest('[data-layer]'); if (!li) return;
    const L = E.layerState[li.dataset.layer];
    if (e.target.type === 'checkbox') L.on = e.target.checked; else { L.opacity = +e.target.value; if (L.opacity > 0) L.on = true; }
    markPreset(null); E.refreshVisibility();
  });
  $('#layers-all').addEventListener('click', () => { for (const l of LAYERS) E.layerState[l.id] = { on: true, opacity: l.id === 'skin' || l.id === 'fascia' ? .25 : l.id === 'meninges' ? .4 : 1 }; markPreset(null); E.refreshVisibility(); });
  const seg = $('#clip-axis'), pos = $('#clip-pos'), flip = $('#clip-flip');
  seg.addEventListener('click', e => {
    const b = e.target.closest('[data-axis]'); if (!b) return;
    seg.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
    const ax = b.dataset.axis; pos.disabled = flip.disabled = ax === 'none';
    if (ax !== 'none' && state.clip.axis === 'none') pos.value = ax === 'x' ? 0 : ax === 'z' ? .05 : .2;
    state.clip.axis = ax; state.clip.pos = +pos.value; applyClip();
  });
  pos.addEventListener('input', () => { state.clip.pos = +pos.value; applyClip(); });
  flip.addEventListener('click', () => { state.clip.flip = !state.clip.flip; applyClip(); });
  $('#unhide-all').addEventListener('click', () => { E.hidden.clear(); E.refreshVisibility(); });
}
function applyClip() {
  if (state.mode !== 'anatomy') return;
  const { axis, pos, flip } = state.clip;
  if (axis === 'none') { E.setClipPlane(null); return; }
  const n = new THREE.Vector3(axis === 'x' ? 1 : 0, axis === 'y' ? 1 : 0, axis === 'z' ? 1 : 0);
  const ext = { x: [-15.5, 15.5], y: [-19.4, 19.6], z: [-13.5, 12] }[axis];
  const v = ext[0] + (pos + 1) / 2 * (ext[1] - ext[0]);
  if (flip) n.negate();
  E.setClipPlane(new THREE.Plane(n.clone().negate(), flip ? -v : v));
}
function updateLayerUI() {
  for (const l of LAYERS) { const L = E.layerState[l.id]; const cb = $('#ly-' + l.id), rg = $('#lyo-' + l.id); if (cb) cb.checked = L.on; if (rg) rg.value = L.opacity; }
}
function updateHidden() { const n = E.hidden.size; $('#hidden-count').textContent = n ? `${n} structure${n > 1 ? 's' : ''} hidden.` : 'No structures hidden.'; }

// ---------- display ----------
function wireDisplay() {
  const scope = $('#labels-scope');
  scope.innerHTML = `<option value="all">Everything visible</option>` + LAYERS.map(l => `<option value="${l.id}">${l.name}</option>`).join('');
  scope.addEventListener('change', () => { state.scope = scope.value; E.invalidate(); });
  $('#labels-on').addEventListener('change', e => { E.labelsOn = e.target.checked; E.invalidate(); });
  $('#labels-density').addEventListener('input', e => { E.labelDensity = +e.target.value; if (sections) sections.density = +e.target.value; E.invalidate(); });
  $('#colour-mode').addEventListener('click', e => { const b = e.target.closest('[data-cm]'); if (!b) return; $$('#colour-mode button').forEach(x => x.classList.toggle('on', x === b)); E.setAtlasColors(b.dataset.cm === 'atlas'); });
  $('#q-shadows').addEventListener('change', e => E.setShadows(e.target.checked));
  $('#q-ao').addEventListener('change', e => { E.aoOn = e.target.checked; E.invalidate(); });
  $('#q-detail').addEventListener('change', e => { shared.uDetail.value = e.target.checked ? 1 : 0; E.invalidate(); });
  $('.views').addEventListener('click', e => {
    const b = e.target.closest('[data-cam]'); if (!b) return;
    const t = E.controls.target.clone(), d = E.camera.position.distanceTo(t);
    E.flyTo(t, t.clone().add(E.viewDir(b.dataset.cam).multiplyScalar(d)));
    if (isMobile()) closeSheets();
  });
}

// ---------- search ----------
function wireSearch() {
  const input = $('#search'), res = $('#search-results');
  let items = [], active = 0;
  const show = () => {
    const q = input.value.trim().toLowerCase();
    if (q.length < 2) { res.hidden = true; return; }
    const terms = q.split(/\s+/);
    items = E.meta.filter(s => terms.every(t => s.label.toLowerCase().includes(t)))
      .sort((a, b) => (a.name.toLowerCase().startsWith(q) ? 0 : 1) - (b.name.toLowerCase().startsWith(q) ? 0 : 1) || a.label.length - b.label.length).slice(0, 40);
    active = 0;
    res.innerHTML = items.length ? items.map((s, i) => `<li role="option" data-id="${s.id}" aria-selected="${i === 0}"><span class="sw" style="background:${LAYER[s.layer].color}"></span>${esc(s.label)}<small>${esc(LAYER[s.layer].name)}</small></li>`).join('')
      : '<li aria-disabled="true"><span class="muted">No structure matches that name.</span></li>';
    res.hidden = false;
  };
  const pick = async (id) => {
    res.hidden = true; input.value = E.meta[id].label; input.blur(); $('#searchbox').classList.remove('open');
    if (state.mode === 'mri') { E.select(id, { reveal: false }); sectionsShow(id); return; }
    if (state.mode !== 'anatomy') { location.hash = 'anatomy'; await setMode('anatomy'); }
    E.select(id, { focus: true });
  };
  input.addEventListener('input', show); input.addEventListener('focus', show);
  input.addEventListener('keydown', e => {
    if (res.hidden) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); active = (active + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length; res.querySelectorAll('li').forEach((li, i) => li.setAttribute('aria-selected', i === active)); res.children[active]?.scrollIntoView({ block: 'nearest' }); }
    else if (e.key === 'Enter' && items[active]) pick(items[active].id);
    else if (e.key === 'Escape') res.hidden = true;
  });
  res.addEventListener('mousedown', e => { const li = e.target.closest('[data-id]'); if (li) { e.preventDefault(); pick(+li.dataset.id); } });
  res.addEventListener('click', e => { const li = e.target.closest('[data-id]'); if (li) pick(+li.dataset.id); });
  input.addEventListener('blur', () => setTimeout(() => { res.hidden = true; }, 180));
  $('#search-toggle').addEventListener('click', () => { const sb = $('#searchbox'); sb.classList.toggle('open'); if (sb.classList.contains('open')) input.focus(); });
}

// ---------- MRI ----------
const MRI_CTX = {
  skin: { skin: 1, eye: 1, ear: 1 },
  deep: { muscles: 1, bones: 1, teeth: 1, arteries: 1, veins: 1, nerves: 1, glands: 1, eye: 1, cartilage: 1, viscera: 1 },
  skull: { bones: 1, teeth: 1, cartilage: 1, brain: 1, arteries: 1 },
  none: {},
};
async function enterMri() {
  E.showGroups(['anatomy', 'mri']);
  if (!sections) {
    const L = $('#loading'); L.hidden = false; L.classList.add('soft'); $('#loading p').textContent = 'Loading the voxel volume…'; $('#loading .bar i').style.width = '0';
    const { Sections, SEQ } = await import('./sections.js');
    sections = new Sections(E); sections.SEQ = SEQ;
    await sections.init(p => $('#loading .bar i').style.width = (p * 100).toFixed(0) + '%');
    sections.onUpdate = mriAfterUpdate;
    L.hidden = true; L.classList.remove('soft');
    setSeq('t1', false);
  }
  E.showGroups(['anatomy', 'mri']);
  E.applyLayers(MRI_CTX[state.mriCtx]);
  E.labelScope = () => false;
  sections.scope = 'all';
  sections.setActive(true);
  syncMriSlider();
  sections.obliqueView();
}
function syncMriSlider() { const { n } = sections.dims(); const sl = $('#mri-slice'); sl.max = n - 1; sl.value = sections.index[sections.plane]; }
function setSeq(q, upd = true) {
  sections.seq = q; const S = sections.SEQ[q];
  sections.level = S.level; sections.width = S.width;
  $$('#mri-seq button').forEach(b => b.classList.toggle('on', b.dataset.seq === q));
  $('#seq-note').textContent = S.name + '. ' + S.note;
  $('#mri-level').value = S.level; $('#mri-width').value = S.width;
  $('#mri-level').disabled = $('#mri-width').disabled = q === 'atlas';
  if (upd) sections.update();
}
function mriAfterUpdate() {
  const V = sections.vol, p = sections.plane, s = sections.index[p], n = sections.dims().n;
  const ax = { sag: 0, cor: 2, ax: 1 }[p], mm = ((V.origin[ax] + (s + .5) * V.h) * 10).toFixed(1);
  const name = { sag: 'SAGITTAL', cor: 'CORONAL', ax: 'AXIAL' }[p];
  $('#hud').textContent = `${name}  ${sections.seq === 'atlas' ? 'ATLAS' : sections.seq.toUpperCase()}\nSlice ${s + 1} / ${n}   ${'xzy'[ax === 0 ? 0 : ax === 2 ? 1 : 2]} = ${mm} mm`;
  $('#mri-pos').textContent = `Slice ${s + 1} of ${n} · ${mm} mm`;
  clearTimeout(mriAfterUpdate.t);
  mriAfterUpdate.t = setTimeout(() => {
    const rows = sections.structuresInSlice().slice(0, 80);
    $('#slice-list').innerHTML = rows.map(r => `<li data-l="${r.L}" class="${r.L - 1 === sections.pinned ? 'sel' : ''}"><i style="background:${r.color}"></i><span>${esc(r.name + (r.s && r.s.side ? ` (${r.s.side})` : ''))}</span><small>${r.area.toFixed(1)} cm²</small></li>`).join('');
  }, 120);
}
let mriRaf = 0;
function mriUpdateSoon() { if (mriRaf) return; mriRaf = requestAnimationFrame(() => { mriRaf = 0; sections.update(); }); }
function wireMriPane() {
  $('#mri-plane').addEventListener('click', e => {
    const b = e.target.closest('[data-plane]'); if (!b || !sections) return;
    $$('#mri-plane button').forEach(x => x.classList.toggle('on', x === b));
    sections.plane = b.dataset.plane; syncMriSlider(); sections.update(); sections.obliqueView();
  });
  $('#mri-slice').addEventListener('input', e => { if (!sections) return; sections.index[sections.plane] = +e.target.value; mriUpdateSoon(); });
  $('#mri-seq').addEventListener('click', e => { const b = e.target.closest('[data-seq]'); if (b && sections) setSeq(b.dataset.seq); });
  $('#mri-level').addEventListener('input', e => { sections.level = +e.target.value; mriUpdateSoon(); });
  $('#mri-width').addEventListener('input', e => { sections.width = +e.target.value; mriUpdateSoon(); });
  $('#mri-face').addEventListener('click', () => { sections.faceView(); if (isMobile()) closeSheets(); });
  $('#mri-oblique').addEventListener('click', () => { sections.obliqueView(); if (isMobile()) closeSheets(); });
  $('#mri-flip').addEventListener('click', () => { sections.flip = !sections.flip; sections.update(); sections.obliqueView(); });
  $('#mri-context').addEventListener('click', e => {
    const b = e.target.closest('[data-ctx]'); if (!b) return;
    $$('#mri-context button').forEach(x => x.classList.toggle('on', x === b));
    state.mriCtx = b.dataset.ctx; E.applyLayers(MRI_CTX[state.mriCtx]);
  });
  $('#slice-list').addEventListener('click', e => { const li = e.target.closest('[data-l]'); if (!li) return; const L = +li.dataset.l; if (L <= E.meta.length) E.select(L - 1, { reveal: false }); });
  // mouse wheel over the stage scrubs slices while Shift is held
  $('#stage').addEventListener('wheel', e => {
    if (state.mode !== 'mri' || !sections || !e.shiftKey) return;
    e.preventDefault(); e.stopPropagation();
    const n = sections.dims().n; sections.index[sections.plane] = Math.max(0, Math.min(n - 1, sections.index[sections.plane] + (e.deltaY > 0 ? 1 : -1)));
    syncMriSlider(); mriUpdateSoon();
  }, { passive: false, capture: true });
}
// move the slice to where a structure has its largest cross-section in the current plane
function sectionsShow(id) {
  if (!sections) return;
  const V = sections.vol, D = V.data, L = id + 1, p = sections.plane;
  const cnt = new Uint32Array(p === 'sag' ? V.nx : p === 'cor' ? V.nz : V.ny);
  for (let y = 0; y < V.ny; y++) for (let z = 0; z < V.nz; z++) { const base = V.nx * (z + V.nz * y); for (let x = 0; x < V.nx; x++) if ((D[base + x] & 0x7fff) === L) cnt[p === 'sag' ? x : p === 'cor' ? z : y]++; }
  let best = -1, m = 0; cnt.forEach((c, i) => { if (c > m) { m = c; best = i; } });
  if (best < 0) return;
  sections.index[p] = best; sections.pinned = id; syncMriSlider(); sections.update();
}

// ---------- layers (specimens) ----------
async function showSpecimen(key) {
  state.spec = key;
  $$('#spec-pick button').forEach(b => b.classList.toggle('on', b.dataset.spec === key));
  if (!specMod) specMod = await import('./specimens.js');
  if (!specimens[key]) specimens[key] = key === 'skin' ? specMod.buildSkin(E) : specMod.buildScalp(E);
  const S = specimens[key];
  E.showGroups([key]);
  E.setClipPlane(new THREE.Plane(new THREE.Vector3(0, 0, -1), S.clipZ));
  S.setExplode(+$('#spec-explode').value); S.setOpacity(+$('#spec-opacity').value);
  E.labelScope = (it) => it.group === key;
  E.frameBox(S.box(), S.view, 1.0);
  $('#spec-parts').innerHTML = S.parts.map(p => `<li data-id="${p.id}"><i style="background:${partColor(p)}"></i><span>${esc(p.name)}</span><small>${esc(p.crumbs.slice(-1)[0] || '')}</small></li>`).join('');
}
function partColor(p) { const m = p.meshes[0]; const mat = [].concat(m.material)[m.material.length > 1 ? 1 : 0]; return mat.map ? '#' + new THREE.Color(0xd8b0a0).getHexString() : '#' + mat.color.getHexString(); }
function wireLayersPane() {
  $('#spec-pick').addEventListener('click', e => { const b = e.target.closest('[data-spec]'); if (b) { E.select(-1); showSpecimen(b.dataset.spec); } });
  $('#spec-explode').addEventListener('input', e => specimens[state.spec]?.setExplode(+e.target.value));
  $('#spec-opacity').addEventListener('input', e => specimens[state.spec]?.setOpacity(+e.target.value));
  $('#spec-parts').addEventListener('click', e => { const li = e.target.closest('[data-id]'); if (li) { E.select(+li.dataset.id); if (isMobile()) closeSheets(); } });
  $('#teeth-list').addEventListener('click', e => { const li = e.target.closest('[data-id]'); if (li) { E.select(+li.dataset.id, { focus: state.teethView === 'arch', reveal: false }); if (isMobile()) closeSheets(); } });
}

// ---------- teeth ----------
async function applyTeeth() {
  $$('#teeth-view button').forEach(b => b.classList.toggle('on', b.dataset.tv === state.teethView));
  $('#teeth-numbering').hidden = state.teethView !== 'arch';
  if (state.teethView === 'molar') {
    if (!specMod) specMod = await import('./specimens.js');
    if (!specimens.molar) specimens.molar = specMod.buildMolar(E);
    const S = specimens.molar;
    E.override.clear(); E.labelText = null;
    E.showGroups(['molar']);
    E.setClipPlane(new THREE.Plane(new THREE.Vector3(0, 0, -1), S.clipZ));
    E.labelScope = (it) => it.group === 'molar';
    E.frameBox(S.box(), 'front34', .95);
    $('#teeth-list-title').textContent = 'Tissues';
    $('#teeth-list').innerHTML = S.parts.map(p => `<li data-id="${p.id}"><i style="background:#${[].concat(p.meshes[0].material)[0].color.getHexString()}"></i><span>${esc(p.name)}</span><small>${esc(p.crumbs.slice(-1)[0])}</small></li>`).join('');
    return;
  }
  E.setClipPlane(null);
  E.showGroups(['anatomy']);
  E.applyLayers({});
  for (const id of E.byLayer.teeth) E.override.set(id, 1);
  for (const s of E.meta) {
    if (s.name === 'Gingiva') E.override.set(s.id, .55);
    if (s.name === 'Mandible' || s.name === 'Maxilla') E.override.set(s.id, .2);
    if (s.name === 'Tongue') E.override.set(s.id, .35);
  }
  E.refreshVisibility();
  E.labelScope = (it) => it.kind === 'anatomy' && it.layer === 'teeth';
  E.labelText = (it) => `${toothNumber(it.name, it.side, state.numSys)}  ${it.name.replace(/ tooth$/, '')}`;
  E.focusIds(E.byLayer.teeth, true, 1.15, 'front34');
  $('#teeth-list-title').textContent = 'Teeth';
  const teeth = E.byLayer.teeth.map(id => E.meta[id]).map(s => ({ s, t: toothInfo(s.name, s.side) })).filter(x => x.t).sort((a, b) => a.t.uni - b.t.uni);
  $('#teeth-list').innerHTML = teeth.map(({ s, t }) => `<li data-id="${s.id}"><i style="background:#f3efe4"></i><span>${esc(t.name)} · ${t.arch === 'U' ? 'upper' : 'lower'} ${s.side === 'L' ? 'left' : 'right'}</span><small>${state.numSys === 'fdi' ? t.fdi : state.numSys === 'palmer' ? t.palmer : '#' + t.uni}</small></li>`).join('');
}
function wireTeethPane() {
  $('#teeth-view').addEventListener('click', e => { const b = e.target.closest('[data-tv]'); if (!b) return; state.teethView = b.dataset.tv; E.select(-1); applyTeeth(); });
  $('#teeth-num').addEventListener('click', e => { const b = e.target.closest('[data-num]'); if (!b) return; state.numSys = b.dataset.num; $$('#teeth-num button').forEach(x => x.classList.toggle('on', x === b)); applyTeeth(); });
}

// ---------- branches ----------
const TREE_LAYER = { arteries: 'arteries', nerves: 'nerves', veins: 'veins' };
function applyTree() {
  const T = TREES[state.tree];
  E.showGroups(['anatomy']); E.setClipPlane(null);
  E.override.clear(); E.applyLayers(T.layers);
  branchSet = null; treeNode = null;
  E.labelScope = (it) => it.kind === 'anatomy' && it.layer === TREE_LAYER[state.tree] && (!branchSet || branchSet.has(it.id));
  $$('#tree-tabs .chip').forEach(c => c.classList.toggle('on', c.dataset.tree === state.tree));
  treeView = renderTree($('#tree'), state.tree, { has3d: (n) => E.byName.has(n.n.toLowerCase()), onPick: pickNode });
  E.setCamera('right34');
}
function pickNode(node) {
  treeNode = node;
  const layer = TREE_LAYER[state.tree];
  const ids = descendants(node).flatMap(n => E.byName.get(n.toLowerCase()) || []);
  E.override.clear();
  if (ids.length && node !== TREES[state.tree].root) {
    branchSet = new Set(ids);
    for (const id of E.byLayer[layer]) E.override.set(id, branchSet.has(id) ? 1 : .12);
  } else branchSet = null;
  E.refreshVisibility();
  const own = (E.byName.get(node.n.toLowerCase()) || []);
  if (ids.length) E.focusIds(ids, true, 1.5);
  if (own.length) E.select(own.find(i => E.meta[i].side !== 'L') ?? own[0], { reveal: false, tree: node });
  else { E.select(-1); renderInfo(-1, { node }); }
  if (isMobile()) closeSheets();
}
function wireBranchesPane() {
  $('#tree-tabs').addEventListener('click', e => { const b = e.target.closest('[data-tree]'); if (!b) return; state.tree = b.dataset.tree; E.select(-1); applyTree(); renderInfo(-1); });
  $('#tree-expand').addEventListener('click', () => treeView && treeView.expandAll());
}

// ---------- selection, info, hover ----------
function onSelect(id, opts = {}) {
  renderInfo(id, opts);
  const peek = $('#peek');
  if (id < 0) { peek.hidden = true; E.labelBottom = 24; return; }
  const it = E.item(id);
  if (isMobile() && it) {
    const sub = it.kind === 'anatomy' ? ((it.side ? (it.side === 'L' ? 'Left · ' : 'Right · ') : '') + LAYER[it.layer].name) : (it.crumbs || []).join(' › ');
    peek.innerHTML = `<div class="t"><b>${esc(it.name)}</b><small>${esc(sub)}</small></div><button type="button" class="btn" data-more>Details</button><button type="button" class="x" aria-label="Clear selection"><svg><use href="#i-close"/></svg></button>`;
    peek.hidden = false; E.labelBottom = 84;
    peek.querySelector('[data-more]').addEventListener('click', () => openSheet('#panel-info'));
    peek.querySelector('.x').addEventListener('click', () => E.select(-1));
  }
  if (state.mode === 'mri' && sections && sections.cur) mriAfterUpdate();
}
const PLACEHOLDER = {
  anatomy: 'Tap or click any structure, or a label, to see its name, where it sits in the hierarchy and a description. Double-click to zoom to it.',
  mri: 'Hover the slice to identify any pixel. Click a structure to pin it; it stays outlined as you move through slices. Hold Shift and scroll to step through slices.',
  layers: 'Every layer and structure in the block can be clicked. Use Explode to pull the layers apart and Tissue to see what runs inside.',
  teeth: 'Click a tooth for its numbers, roots, cusps, eruption age and nerve and blood supply.',
  branches: 'Pick a branch in the tree to highlight it and everything downstream of it in 3D.',
};
function renderInfo(id, opts = {}) {
  const el = $('#info');
  if (id < 0) {
    if (opts.node) { el.innerHTML = nodeHTML(opts.node, false); return; }
    el.innerHTML = `<p class="eyebrow">${MODES.find(m => m.id === state.mode)?.title || ''}</p><h2 class="info-name">Nothing selected</h2><p class="muted">${PLACEHOLDER[state.mode] || ''}</p>`;
    return;
  }
  const it = E.item(id); if (!it) return;
  if (it.kind !== 'anatomy') {
    el.innerHTML = `<p class="eyebrow">${esc((it.crumbs || [])[0] || 'Specimen')}</p><h2 class="info-name">${esc(it.name)}</h2>
      ${it.crumbs ? `<ol class="crumbs">${it.crumbs.map(c => `<li>${esc(c)}</li>`).join('')}</ol>` : ''}
      <p class="desc">${esc(it.desc || '')}</p>`;
    return;
  }
  const L = LAYER[it.layer], d = E.desc[it.name.toLowerCase()];
  const crumbs = it.group.filter(g => !/^(Arterial system|Venous system|Systemic arteries|Systemic veins)$/.test(g)).map(g => g.replace(/\.[lrg]$/, '')).slice(-4);
  const tooth = it.layer === 'teeth' ? toothInfo(it.name, it.side) : null;
  const pair = it.side ? E.meta.find(x => x.name === it.name && x.side && x.side !== it.side) : null;
  el.innerHTML = `${opts.tree ? nodeHTML(opts.tree, true) + '<hr class="sep">' : ''}<p class="eyebrow">${state.mode === 'mri' ? 'On the slice' : 'Selected structure'}</p>
    <h2 class="info-name">${esc(it.name)}</h2>
    <div class="row wrap"><span class="pill"><i style="background:${L.color}"></i>${esc(L.name)}</span>${it.side ? `<span class="pill">${it.side === 'L' ? 'Left side' : 'Right side'}</span>` : ''}</div>
    ${crumbs.length ? `<ol class="crumbs">${crumbs.map(c => `<li>${esc(c)}</li>`).join('')}</ol>` : ''}
    ${tooth ? `<div class="num-sys"><span class="pill">Universal <b>&nbsp;${tooth.uni}</b></span><span class="pill">FDI <b>&nbsp;${tooth.fdi}</b></span><span class="pill">Palmer <b>&nbsp;${tooth.palmer}</b></span></div><dl class="kv">${tooth.rows.map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join('')}</dl>` : ''}
    <div class="btns">
      ${state.mode === 'mri' ? '<button class="btn primary" data-act="best" type="button">Best slice</button><button class="btn" data-act="3d" type="button">Show in Anatomy</button>' : '<button class="btn primary" data-act="focus" type="button">Zoom to</button>'}
      ${state.mode === 'anatomy' ? '<button class="btn" data-act="isolate" type="button">Isolate</button><button class="btn" data-act="hide" type="button">Hide</button>' : ''}
      ${pair ? '<button class="btn" data-act="pair" type="button">Other side</button>' : ''}
      ${state.mode !== 'mri' ? '<button class="btn" data-act="mri" type="button">See on MRI</button>' : ''}
    </div>
    ${d ? `<div class="desc">${descriptionHTML(d)}</div><p class="desc-src">Text adapted from Wikipedia via Z-Anatomy (CC BY-SA).</p>` : ''}`;
  el.querySelectorAll('[data-act]').forEach(b => b.addEventListener('click', async () => {
    const a = b.dataset.act;
    if (a === 'focus') { E.focusIds([id], true, 2.6); closeSheets(); }
    if (a === 'hide') { E.hidden.add(id); E.select(-1); E.refreshVisibility(); }
    if (a === 'isolate') { for (const s of E.meta) if (s.id !== id) E.hidden.add(s.id); E.refreshVisibility(); E.focusIds([id], true, 2.6); closeSheets(); }
    if (a === 'pair' && pair) E.select(pair.id, { focus: state.mode !== 'mri', reveal: state.mode !== 'mri' && state.mode !== 'teeth' && state.mode !== 'branches' });
    if (a === 'mri') { location.hash = 'mri'; await setMode('mri'); E.select(id, { reveal: false }); sectionsShow(id); }
    if (a === 'best') { sectionsShow(id); closeSheets(); }
    if (a === '3d') { location.hash = 'anatomy'; await setMode('anatomy'); E.select(id, { focus: true }); }
  }));
}
function nodeHTML(node, compact) {
  const kids = node.c ? node.c.map(c => c.n) : [];
  return `<p class="eyebrow">${TREES[state.tree].title}</p><h2 class="info-name">${esc(node.n)}</h2>${node.d ? `<p class="desc">${esc(node.d)}</p>` : ''}
    ${kids.length ? `<p class="muted small">${kids.length} branch${kids.length > 1 ? 'es' : ''}: ${esc(kids.join(', '))}.</p>` : ''}
    ${!compact && !E.byName.has(node.n.toLowerCase()) ? '<p class="muted small">This branch is not modelled in the 3D dataset; its modelled sub-branches are highlighted.</p>' : ''}`;
}
function onHover(h) {
  const tip = $('#tip');
  if (!h) { tip.hidden = true; return; }
  const it = E.item(h.id); if (!it) { tip.hidden = true; return; }
  let name = h.name || it.name, sub = h.sub;
  if (!h.name) sub = it.kind === 'anatomy' ? ((it.side ? (it.side === 'L' ? 'Left · ' : 'Right · ') : '') + LAYER[it.layer].name) : (it.crumbs || []).slice(-1)[0];
  if (state.mode === 'teeth' && it.kind === 'anatomy' && it.layer === 'teeth') { const t = toothInfo(it.name, it.side); if (t) sub = `#${t.uni} · FDI ${t.fdi} · ${it.side === 'L' ? 'left' : 'right'}`; }
  tip.innerHTML = `${esc(name)}<small>${esc(sub || '')}</small>`;
  tip.style.left = h.x + 'px'; tip.style.top = h.y + 'px'; tip.hidden = false;
}

if (!location.hash) { let m = null; try { m = localStorage.getItem('hna-mode'); } catch (e) { /* ignore */ } if (m && MODES.some(x => x.id === m)) history.replaceState(null, '', '#' + m); }
boot();
