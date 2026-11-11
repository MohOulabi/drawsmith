/**
 * File access for tests only; nothing in the package entry imports this. The
 * package compiles without Node's types (core must not use Node built-ins), so
 * tests reach Node through a dynamic import typed with just the calls they
 * make.
 */

interface NodeFs {
  readFileSync(path: string, encoding: 'utf8'): string;
  readdirSync(path: string): string[];
  statSync(path: string): { isDirectory(): boolean };
}

interface NodePath {
  dirname(path: string): string;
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

const HERE = path.dirname(
  url.fileURLToPath((import.meta as unknown as { url: string }).url)
);

/** Absolute path of `relative`, resolved against this folder. */
export function here(relative: string): string {
  return path.resolve(HERE, relative);
}

/** Reads a UTF-8 text file. */
export function readText(file: string): string {
  return fs.readFileSync(file, 'utf8');
}

/** Every file under `dir` whose name ends with `suffix`, sorted by path. */
export function listFiles(dir: string, suffix: string): string[] {
  const out: string[] = [];
  for (const name of fs.readdirSync(dir).sort()) {
    const file = path.resolve(dir, name);
    if (fs.statSync(file).isDirectory()) out.push(...listFiles(file, suffix));
    else if (name.endsWith(suffix)) out.push(file);
  }
  return out;
}
