import { readFileSync, writeFileSync } from 'node:fs'; import { createHash } from 'node:crypto';
const root = new URL('../', import.meta.url), sw = readFileSync(new URL('sw.js', root), 'utf8'), h = createHash('sha256');
for (const f of JSON.parse(sw.match(/FILES = (\[[^\]]+\])/)[1].replace(/'/g, '"'))) h.update(readFileSync(new URL(f === './' ? 'index.html' : f, root)));
const v = h.digest('hex').slice(0, 12); writeFileSync(new URL('sw.js', root), sw.replace(/VERSION = '[^']*'/, `VERSION = '${v}'`)); console.log('version', v);
