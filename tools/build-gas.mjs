import { rmSync, mkdirSync, readdirSync, copyFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'gas-dist');

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

const copied = [];
function copy(src, name) {
  copyFileSync(src, path.join(out, name));
  copied.push(name);
}

for (const f of readdirSync(path.join(root, 'gas')).sort()) {
  if (f.endsWith('.js')) copy(path.join(root, 'gas', f), f);
}
copy(path.join(root, 'shared', 'domain.js'), 'Domain.js');
copy(path.join(root, 'gas', 'appsscript.json'), 'appsscript.json');

console.log('gas-dist/ written:');
for (const n of copied) console.log('  ' + n);
