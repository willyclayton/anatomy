// Bundle index.html + CSS + JS modules into a single self-contained page body
// (for hosts that want one HTML file next to the data/ folder).
import fs from 'fs';
import path from 'path';
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const outFile = process.argv[2] || path.join(ROOT, 'build/artifact/index.html');
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const css = fs.readFileSync(path.join(ROOT, 'assets/css/app.css'), 'utf8');
const pick = (re) => (html.match(re) || [''])[0];
const title = pick(/<title>[\s\S]*?<\/title>/);
const fonts = pick(/<link rel="stylesheet" href="https:\/\/fonts\.googleapis\.com[^>]*>/);
const importmap = pick(/<script type="importmap">[\s\S]*?<\/script>/);
const app = html.slice(html.indexOf('<!--APP-->') + 10, html.indexOf('<!--/APP-->'));
const order = ['data', 'labels', 'textures', 'engine', 'teeth', 'branches', 'sections', 'specimens', 'main'];
const ext = new Set();
let body = '';
for (const name of order) {
  let src = fs.readFileSync(path.join(ROOT, 'assets/js', name + '.js'), 'utf8');
  const exports = [];
  src = src.replace(/^import\s+[^;]*?\s+from\s+'(three[^']*)';\s*$/mg, (m) => { ext.add(m.trim()); return ''; });
  src = src.replace(/^import\s+\{([^}]*)\}\s+from\s+'\.\/(\w+)\.js';\s*$/mg, (m, names, mod) => `const {${names}} = __${mod};`);
  src = src.replace(/^import\s+\*\s+as\s+(\w+)\s+from\s+'\.\/(\w+)\.js';\s*$/mg, (m, ns, mod) => `const ${ns} = __${mod};`);
  src = src.replace(/^export\s+(async\s+function|function|class|const|let)\s+(\w+)/mg, (m, kw, id) => { exports.push(id); return `${kw} ${id}`; });
  src = src.replace(/await import\('\.\/(\w+)\.js'\)/g, (m, mod) => `__${mod}`);
  if (/^\s*(import|export)\s/m.test(src)) throw new Error('unbundled import/export left in ' + name);
  body += `const __${name} = (() => {\n${src}\nreturn { ${exports.join(', ')} };\n})();\n`;
}
const page = `${title}
${fonts}
<style>
${css}
</style>
${importmap}
<script>window.HNA_DATA = { mesh: 'data/headneck.b64.txt', volume: 'data/volume.b64.txt' };</script>
${app}
<script type="module">
${[...ext].join('\n')}
${body}
</script>
`;
fs.mkdirSync(path.dirname(outFile), { recursive: true });
fs.writeFileSync(outFile, page);
// base64 text copies of the binary data for hosts that only serve text/image types
fs.mkdirSync(path.join(path.dirname(outFile), 'data'), { recursive: true });
for (const f of ['headneck', 'volume']) fs.writeFileSync(path.join(path.dirname(outFile), 'data', f + '.b64.txt'), fs.readFileSync(path.join(ROOT, 'data', f + '.bin')).toString('base64'));
console.log('wrote', outFile, page.length, 'bytes');
