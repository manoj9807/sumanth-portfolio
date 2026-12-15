// Fails if any installed package carries a licence the org prohibits
// (GPL, AGPL, LGPL, SSPL, Commons Clause); lists anything outside the
// known-permissive set for a human to look at.
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const PROHIBITED = /GPL|AGPL|LGPL|SSPL|Commons-Clause/i;
const KNOWN_OK = new Set([
  'MIT', 'Apache-2.0', 'BSD-2-Clause', 'BSD-3-Clause', 'ISC', '0BSD',
  'OFL-1.1', 'CC0-1.0', 'BlueOak-1.0.0', 'Python-2.0',
]);

function licenceOf(pkg) {
  if (typeof pkg.license === 'string') return pkg.license;
  if (pkg.license && typeof pkg.license.type === 'string') return pkg.license.type;
  if (Array.isArray(pkg.licenses)) return pkg.licenses.map((l) => l.type ?? l).join(' OR ');
  return 'UNKNOWN';
}

function* packages(dir) {
  if (!existsSync(dir)) return;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.name.startsWith('.')) continue;
    const full = join(dir, entry.name);
    if (entry.name.startsWith('@')) {
      yield* packages(full);
      continue;
    }
    const manifest = join(full, 'package.json');
    if (existsSync(manifest)) yield manifest;
    yield* packages(join(full, 'node_modules'));
  }
}

const bad = [];
const review = [];
let count = 0;
for (const manifest of packages('node_modules')) {
  let pkg;
  try {
    pkg = JSON.parse(readFileSync(manifest, 'utf8'));
  } catch (err) {
    console.error(`could not parse ${manifest}: ${err.message}`);
    process.exitCode = 1;
    continue;
  }
  if (!pkg.name || !pkg.version) continue;
  count++;
  const lic = licenceOf(pkg);
  const id = `${pkg.name}@${pkg.version} (${lic})`;
  if (PROHIBITED.test(lic)) bad.push(id);
  else if (!lic.split(/\s+(?:OR|AND)\s+|[()]/).filter(Boolean).every((part) => KNOWN_OK.has(part))) review.push(id);
}

console.log(`checked ${count} packages`);
if (review.length) console.log(`outside the known-permissive list (review):\n  ${review.join('\n  ')}`);
if (bad.length) {
  console.error(`PROHIBITED licences:\n  ${bad.join('\n  ')}`);
  process.exit(1);
}
