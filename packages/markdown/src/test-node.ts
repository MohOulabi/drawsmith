/**
 * Node for tests only; nothing the package exports imports this. The
 * package compiles without Node's types, so tests reach Node through a
 * dynamic import typed with just the calls they make.
 */

interface NodeFs {
  readFileSync(path: string, encoding: 'utf8'): string;
  readdirSync(path: string): string[];
  statSync(path: string): { isDirectory(): boolean };
  mkdtempSync(prefix: string): string;
  rmSync(path: string, options: { recursive: true; force: true }): void;
}

const FS: string = 'node:fs';
const OS: string = 'node:os';
const URL_: string = 'node:url';

const PATH: string = 'node:path';

const fs = (await import(FS)) as NodeFs;
const os = (await import(OS)) as { tmpdir(): string };
const url = (await import(URL_)) as { fileURLToPath(url: string): string };
const path = (await import(PATH)) as {
  dirname(path: string): string;
  resolve(...paths: string[]): string;
};

/** The repository's corpus folder, with a slash at the end. */
export const CORPUS: string = `${path.resolve(
  path.dirname(
    url.fileURLToPath((import.meta as unknown as { url: string }).url)
  ),
  '../../../corpus'
)}/`;

export function readText(file: string): string {
  return fs.readFileSync(file, 'utf8');
}

/** Every file under `dir` whose name ends with `suffix`, sorted by path. */
export function listFiles(dir: string, suffix: string): string[] {
  const out: string[] = [];
  for (const name of fs.readdirSync(dir).sort()) {
    const file = `${dir.replace(/\/$/, '')}/${name}`;
    if (fs.statSync(file).isDirectory()) out.push(...listFiles(file, suffix));
    else if (name.endsWith(suffix)) out.push(file);
  }
  return out;
}

/** A new, empty folder for one test, and how to remove it. */
export function temporaryFolder(): { dir: string; remove(): void } {
  const dir = fs.mkdtempSync(`${os.tmpdir()}/drawsmith-markdown-`);
  return {
    dir,
    remove: () => fs.rmSync(dir, { recursive: true, force: true }),
  };
}

/** The names of the files in a folder. */
export function filesIn(dir: string): string[] {
  return fs.readdirSync(dir).sort();
}
