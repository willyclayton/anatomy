import fs from 'fs';
const dir = '../build/za/Resources/Descriptions/OriginalDescriptions/';
const out = {};
for (const f of fs.readdirSync(dir)) {
  let t = fs.readFileSync(dir + f, 'utf8').replace(/\r/g, '');
  const name = f.replace(/\.txt$/, '');
  const lines = t.split('\n').map(s => s.trim());
  // drop title line(s) (uppercase heading)
  let body = [];
  for (const l of lines) {
    if (!l) continue;
    if (l === l.toUpperCase() && /[A-Z]/.test(l) && body.length === 0) continue;
    if (/^==\s*(See also|References|External links|Additional images|Gallery|Notes)\s*==/i.test(l)) break;
    body.push(l);
  }
  // build paragraphs, keep headings as markers
  const paras = [];
  let len = 0;
  for (const l of body) {
    const h = l.match(/^=+\s*(.*?)\s*=+$/);
    if (h) { paras.push('## ' + h[1]); continue; }
    if (len > 1400) break;
    paras.push(l); len += l.length;
  }
  while (paras.length && paras[paras.length - 1].startsWith('## ')) paras.pop();
  if (paras.length) out[name.toLowerCase()] = paras.join('\n');
}
fs.writeFileSync('../build/out/descriptions.json', JSON.stringify(out));
console.log(Object.keys(out).length, fs.statSync('../build/out/descriptions.json').size);
