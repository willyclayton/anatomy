// App shell: hash routing between views, lazy initialisation, mobile bottom sheets.
import { Atlas3D } from './atlas3d.js';

const views = {};
let atlas = null, mri = null, plates = null;
const VIEWS = ['dissection', 'mri', 'skin', 'teeth', 'branches'];

async function ensure(view) {
  if (view === 'dissection' && !atlas) {
    atlas = new Atlas3D(document.getElementById('view-dissection'));
    views.dissection = atlas;
    await atlas.init();
    window.__atlas = atlas;
  }
  if (view === 'mri' && !mri) {
    const { MRIViewer } = await import('./mri.js');
    mri = new MRIViewer(document.getElementById('view-mri'));
    views.mri = mri;
    await mri.init();
    window.__mri = mri;
  }
  if ((view === 'skin' || view === 'teeth' || view === 'branches') && !plates) {
    plates = await import('./plates.js');
  }
  if (view === 'skin' && !views.skin) { views.skin = plates.initSkin(document.getElementById('skin-plates')); }
  if (view === 'teeth' && !views.teeth) { views.teeth = plates.initTeeth(document.getElementById('teeth-plates'), goto3D); }
  if (view === 'branches' && !views.branches) {
    const { initBranches } = await import('./branches.js');
    views.branches = initBranches(document.getElementById('branch-plates'), goto3D);
  }
}

// open the 3D view on a named structure or preset
async function goto3D(opts) {
  location.hash = 'dissection';
  await route();
  if (!atlas) return;
  if (opts.preset) atlas.applyPreset(opts.preset);
  if (opts.names) {
    const ids = atlas.meta.filter(s => opts.names.some(n => s.name.toLowerCase() === n.toLowerCase())).map(s => s.id);
    if (ids.length) {
      const pick = ids.find(id => atlas.meta[id].side !== 'L') ?? ids[0];
      atlas.select(pick, true);
    }
  }
}

async function route() {
  const raw = (location.hash || '#dissection').slice(1);
  let view = raw.split('-')[0];
  if (!VIEWS.includes(view)) view = 'dissection';
  for (const v of VIEWS) {
    const el = document.getElementById('view-' + v);
    el.hidden = v !== view;
    const tab = document.querySelector(`.tab[data-view="${v}"]`);
    tab.setAttribute('aria-selected', v === view ? 'true' : 'false');
  }
  if (atlas) atlas.setActive(view === 'dissection');
  if (mri) mri.setActive(view === 'mri');
  try { localStorage.setItem('hna-view', view); } catch (e) { /* storage unavailable */ }
  await ensure(view);
  if (view === 'dissection') atlas.setActive(true);
  if (view === 'mri') {
    mri.setActive(true);
    const m = raw.match(/^mri-(\d+)$/);
    if (m) mri.showStructure(+m[1]);
  }
}

// mobile bottom sheets
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-open]');
  if (!b) return;
  const p = document.getElementById(b.dataset.open);
  const open = !p.classList.contains('open');
  document.querySelectorAll('.panel.open').forEach(x => x.classList.remove('open'));
  p.classList.toggle('open', open);
  document.getElementById('scrim').hidden = !open;
});
document.getElementById('scrim').addEventListener('click', () => {
  document.querySelectorAll('.panel.open').forEach(x => x.classList.remove('open'));
  document.getElementById('scrim').hidden = true;
});

window.addEventListener('hashchange', route);
if (!location.hash) {
  let v = null;
  try { v = localStorage.getItem('hna-view'); } catch (e) { /* ignore */ }
  if (v && VIEWS.includes(v) && v !== 'dissection') location.hash = v;
}
route();
