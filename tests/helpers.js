import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import vm from 'node:vm';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export function loadDomain() {
  const code = readFileSync(path.join(root, 'shared', 'domain.js'), 'utf8');
  const context = vm.createContext({});
  vm.runInContext(code, context, { filename: 'shared/domain.js' });
  return context.Domain;
}
