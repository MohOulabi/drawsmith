/**
 * File access for tests only; nothing the package exports imports this. The
 * package compiles without Node's types, so tests reach Node through a
 * dynamic import typed with just the calls they make.
 */

interface NodeFs {
  readFileSync(path: string, encoding: 'utf8'): string;
  readdirSync(path: string): string[];
}

interface NodePath {
  dirname(path: string): string;
  join(...paths: string[]): string;
  resolve(...paths: string[]): string;
}

interface NodeUrl {
  fileURLToPath(url: string): string;
}

const FS: string = 'node:fs';
const PATH: string = 'node:path';
const URL_: string = 'node:url';

const fs = (await import(FS)) as NodeFs;
const path = (await import(PATH)) as NodePath;
const url = (await import(URL_)) as NodeUrl;

const CORPUS = path.resolve(
  path.dirname(url.fileURLToPath(import.meta.url)),
  '../../../../corpus'
);

/** Every file in a corpus folder, as [relative path, text]. */
export function corpusFiles(
  folder: string,
  extension: string
): [string, string][] {
  const out: [string, string][] = [];
  const root = path.join(CORPUS, folder);
  for (const kind of fs.readdirSync(root).sort()) {
    let names: string[];
    try {
      names = fs.readdirSync(path.join(root, kind));
    } catch {
      continue;
    }
    for (const name of names.sort())
      if (name.endsWith(extension))
        out.push([
          `${folder}/${kind}/${name}`,
          fs.readFileSync(path.join(root, kind, name), 'utf8'),
        ]);
  }
  return out;
}

/** One corpus file's text. */
export function corpusFile(relative: string): string {
  return fs.readFileSync(path.join(CORPUS, relative), 'utf8');
}

/** A file's text by its path from the repository's root. */
export function repoFile(relative: string): string {
  return fs.readFileSync(path.join(CORPUS, '..', relative), 'utf8');
}
