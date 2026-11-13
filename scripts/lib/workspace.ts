import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/* The parts of a package.json the checks read. Everything is optional: a
   half-written manifest must not crash a check that only wants to report it. */
export interface Manifest {
  name?: string;
  version?: string;
  private?: boolean;
  license?: unknown;
  licenses?: unknown;
  main?: string;
  module?: string;
  exports?: unknown;
  workspaces?: string[] | { packages?: string[] };
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
  optionalDependencies?: Record<string, string>;
}

export interface Workspace {
  /* Absolute path of the package folder. */
  dir: string;
  /* Path relative to the repository root, with forward slashes. */
  path: string;
  manifest: Manifest;
}

export function readManifest(dir: string): Manifest {
  return JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
}

/* Expands the root `workspaces` entries. Two forms are supported, which is
   all this repository uses: `folder/*` for every package in a folder, and a
   plain `folder` for one package. Anything else is an error, not a silent
   skip. */
export function listWorkspaces(root: string): Workspace[] {
  const rootManifest = readManifest(root);
  const globs = Array.isArray(rootManifest.workspaces)
    ? rootManifest.workspaces
    : (rootManifest.workspaces?.packages ?? []);
  const found: Workspace[] = [];
  for (const glob of globs) {
    const one = /^[\w.-]+$/.exec(glob);
    if (one) {
      const dir = join(root, glob);
      if (existsSync(join(dir, 'package.json'))) {
        found.push({ dir, path: glob, manifest: readManifest(dir) });
      }
      continue;
    }
    const match = /^([\w.-]+)\/\*$/.exec(glob);
    if (!match?.[1]) {
      throw new Error(`unsupported workspace pattern: ${glob}`);
    }
    const parent = match[1];
    const parentDir = join(root, parent);
    if (!existsSync(parentDir)) continue;
    for (const entry of readdirSync(parentDir, { withFileTypes: true })) {
      const dir = join(parentDir, entry.name);
      if (!entry.isDirectory() || !existsSync(join(dir, 'package.json'))) {
        continue;
      }
      found.push({
        dir,
        path: `${parent}/${entry.name}`,
        manifest: readManifest(dir),
      });
    }
  }
  return found.sort((a, b) => a.path.localeCompare(b.path));
}

/* `packages/*` only: the libraries Drawsmith ships. */
export function listPackages(root: string): Workspace[] {
  return listWorkspaces(root).filter(w => w.path.startsWith('packages/'));
}

/* Reads `--name value` from the command line. */
export function argument(name: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`);
  return index === -1 ? undefined : process.argv[index + 1];
}
