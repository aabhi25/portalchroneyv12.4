// Builds public/chroney-characters.js from scripts/characters/characters.js, bundling only the
// parts of three.js it uses. three.js is not in package.json (that list cannot install on every
// machine), so the pinned version is fetched into a temporary folder the first time.
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';

const THREE = '0.149.0';
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');
const dir = path.join(os.tmpdir(), `chroney-three-${THREE}`);
if (!fs.existsSync(path.join(dir, 'node_modules/three/package.json'))) {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'package.json'), '{"private":true}');
  execSync(`npm install --no-audit --no-fund --no-save three@${THREE}`, { cwd: dir, stdio: 'inherit' });
}
await esbuild.build({
  entryPoints: [path.join(here, 'characters.js')],
  outfile: path.join(root, 'public/chroney-characters.js'),
  bundle: true,
  minify: true,
  format: 'iife',
  target: 'es2018',
  nodePaths: [path.join(dir, 'node_modules')],
  legalComments: 'none',
  banner: { js: `/* Chroney 3D chat characters, built from scripts/characters/characters.js (npm run characters:build). Includes three.js r${THREE.split('.')[1]}, MIT licence, copyright 2010-2022 three.js authors. */` },
});
const size = fs.statSync(path.join(root, 'public/chroney-characters.js')).size;
console.log(`public/chroney-characters.js: ${(size / 1024).toFixed(0)} KB`);
