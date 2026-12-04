/* Builds the registry a host's shadcn command reads, into registry/dist/r.

   Each file the manifest lists is written as a host receives it (see
   `lib/registry-stage.ts`) into registry/dist/staged, beside a copy of the
   manifest, and `shadcn build` reads that copy. Run by
   `bun run --cwd registry build:registry`. */

import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { stageSource } from './lib/registry-stage';

const REGISTRY = join(import.meta.dir, '..', 'registry');
const STAGED = join(REGISTRY, 'dist', 'staged');

interface Manifest {
  items: { files: { path: string }[] }[];
}

const text = readFileSync(join(REGISTRY, 'registry.json'), 'utf8');
const manifest = JSON.parse(text) as Manifest;
const sources = new Set(
  manifest.items.flatMap(item => item.files.map(file => file.path))
);

rmSync(STAGED, { recursive: true, force: true });
rmSync(join(REGISTRY, 'dist', 'r'), { recursive: true, force: true });
for (const path of sources) {
  const source = readFileSync(join(REGISTRY, path), 'utf8');
  const staged = /\.tsx?$/.test(path)
    ? stageSource(path, source, sources)
    : source;
  mkdirSync(dirname(join(STAGED, path)), { recursive: true });
  writeFileSync(join(STAGED, path), staged);
}
writeFileSync(join(STAGED, 'registry.json'), text);

const built = Bun.spawnSync(
  ['bunx', 'shadcn@4.23.0', 'build', 'registry.json', '--output', '../r'],
  { cwd: STAGED, stdout: 'inherit', stderr: 'inherit' }
);
process.exit(built.exitCode ?? 1);
