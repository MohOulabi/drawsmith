import {
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';

/* A throwaway repository for the script tests. Files are given as
   path -> contents (objects become JSON); links as path -> target, both
   relative to the fixture root. */
export interface Fixture {
  root: string;
  remove: () => void;
}

export function makeFixture(
  files: Record<string, string | object>,
  links: Record<string, string> = {}
): Fixture {
  const root = mkdtempSync(join(tmpdir(), 'drawsmith-scripts-'));
  for (const [path, contents] of Object.entries(files)) {
    const full = join(root, path);
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(
      full,
      typeof contents === 'string'
        ? contents
        : `${JSON.stringify(contents, null, 2)}\n`
    );
  }
  for (const [path, target] of Object.entries(links)) {
    const full = join(root, path);
    mkdirSync(dirname(full), { recursive: true });
    symlinkSync(relative(dirname(full), join(root, target)), full, 'dir');
  }
  return {
    root,
    remove: () => rmSync(root, { recursive: true, force: true }),
  };
}

/* The skeleton every fixture shares: a root manifest with packages/*. */
export const ROOT_MANIFEST: object = {
  name: 'fixture',
  private: true,
  license: 'MIT',
  workspaces: ['packages/*'],
};

export function workspacePackage(
  name: string,
  extra: Record<string, unknown> = {}
): object {
  return { name, version: '0.0.0', license: 'MIT', ...extra };
}
