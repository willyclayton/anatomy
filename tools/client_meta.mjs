// Write compact client metadata + copy data into the repo.
import fs from 'fs';
const OUT = '../build/out/';
const DEST = process.argv[2] || '../data/';
const meta = JSON.parse(fs.readFileSync(OUT + 'structures.json'));
const desc = JSON.parse(fs.readFileSync(OUT + 'descriptions.json'));
const groups = []; const gIndex = new Map();
const gid = (path) => { const k = path.join('/'); if (!gIndex.has(k)) { gIndex.set(k, groups.length); groups.push(path); } return gIndex.get(k); };
const S = meta.map(m => ({
  n: m.n, s: m.side === 'left' ? 'L' : m.side === 'right' ? 'R' : '', l: m.layer, c: m.primCats,
  g: gid(m.group), a: m.a, b: [...m.min, ...m.max]
}));
// descriptions only for structures present (match by base name or source name)
const D = {};
for (const m of meta) {
  const keys = [m.n.toLowerCase(), m.src.replace(/\.+[lr]$/, '').replace(/^\(|\)$/g, '').toLowerCase()];
  for (const k of keys) if (desc[k] && !D[m.n.toLowerCase()]) D[m.n.toLowerCase()] = desc[k];
}
fs.mkdirSync(DEST, { recursive: true });
fs.writeFileSync(DEST + 'structures.json', JSON.stringify({ groups, s: S }));
fs.writeFileSync(DEST + 'descriptions.json', JSON.stringify(D));
fs.copyFileSync(OUT + 'headneck.bin', DEST + 'headneck.bin');
fs.copyFileSync(OUT + 'volume.bin', DEST + 'volume.bin');
fs.copyFileSync(OUT + 'volume.json', DEST + 'volume.json');
console.log('structures', S.length, 'desc', Object.keys(D).length, 'groups', groups.length);
for (const f of fs.readdirSync(DEST)) console.log(f, fs.statSync(DEST + f).size);
