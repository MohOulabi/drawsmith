// Drawings kept by the hash of their source and options: in memory for the
// life of the process, and, when a site gives a folder, as plain JSON files
// that outlive it. A docs site rebuilt on every save draws each diagram
// once.

import type { RenderResult } from '@drawsmith/core/render';

/** The most drawings kept in memory; the oldest goes first. */
const MEMORY_LIMIT = 1000;

const memory = new Map<string, Promise<RenderResult>>();

/** Forgets every drawing kept in memory. Files in a cache folder stay. */
export function clearDrawsmithCache(): void {
  memory.clear();
}

/** The drawing kept in memory for a key, if any. */
export function fromMemory(key: string): Promise<RenderResult> | undefined {
  return memory.get(key);
}

/** Keeps a drawing in memory; one that fails is not kept. */
export function toMemory(key: string, result: Promise<RenderResult>): void {
  memory.set(key, result);
  if (memory.size > MEMORY_LIMIT) {
    const oldest = memory.keys().next().value;
    if (oldest !== undefined) memory.delete(oldest);
  }
  result.catch(() => memory.delete(key));
}

interface Encoder {
  encode(text: string): Uint8Array;
}

interface Digest {
  digest(algorithm: 'SHA-256', data: Uint8Array): Promise<ArrayBuffer>;
}

/** SHA-256 of a text as hex, with the Web Crypto that Node, Bun, Deno and
 *  browsers all have. */
export async function sha256(text: string): Promise<string> {
  const web = globalThis as unknown as {
    crypto?: { subtle?: Digest };
    TextEncoder: new () => Encoder;
  };
  const subtle = web.crypto?.subtle;
  if (!subtle) throw new Error('No Web Crypto to hash diagrams with.');
  const bytes = new Uint8Array(
    await subtle.digest('SHA-256', new web.TextEncoder().encode(text))
  );
  let hex = '';
  for (const byte of bytes) hex += byte.toString(16).padStart(2, '0');
  return hex;
}

/* Node's file system, reached only when a cache folder is given, so the
   plugin still loads where there is none (a browser playground). Typed with
   just the calls made here. */
interface NodeFs {
  readFile(path: string, encoding: 'utf8'): Promise<string>;
  writeFile(path: string, data: string, encoding: 'utf8'): Promise<void>;
  rename(from: string, to: string): Promise<void>;
  mkdir(path: string, options: { recursive: true }): Promise<unknown>;
}

const FS: string = 'node:fs/promises';
let fs: Promise<NodeFs> | undefined;

function nodeFs(): Promise<NodeFs> {
  fs ??= import(FS) as Promise<NodeFs>;
  return fs;
}

function fileOf(dir: string, key: string): string {
  return `${dir.replace(/[\\/]+$/, '')}/${key}.json`;
}

/** The drawing stored in a cache folder for a key, or undefined when there
 *  is none or it cannot be read. */
export async function fromFolder(
  dir: string,
  key: string
): Promise<RenderResult | undefined> {
  try {
    const text = await (await nodeFs()).readFile(fileOf(dir, key), 'utf8');
    const value = JSON.parse(text) as RenderResult;
    return typeof value?.status === 'string' ? value : undefined;
  } catch {
    return undefined;
  }
}

/** Stores a drawing in a cache folder. A file is written whole under
 *  another name and then renamed, so a build that stops halfway never
 *  leaves half a file; a folder that cannot be written is left alone. */
export async function toFolder(
  dir: string,
  key: string,
  result: RenderResult
): Promise<void> {
  try {
    const node = await nodeFs();
    await node.mkdir(dir, { recursive: true });
    const file = fileOf(dir, key);
    const temporary = `${file}.${Math.random().toString(36).slice(2)}.tmp`;
    await node.writeFile(temporary, JSON.stringify(result), 'utf8');
    await node.rename(temporary, file);
  } catch {
    // A cache that cannot be written only makes the next build slower.
  }
}
