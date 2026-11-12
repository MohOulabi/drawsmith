/* Glob patterns over the file system, the same on every platform and
   runtime. Node 22's `fs.glob` was experimental until 22.17 (it prints a
   warning before that) and its order and separators differ between Node,
   Bun and Windows, so the command walks folders itself: a few dozen lines
   that need no dependency.

   What a pattern may hold: `*` (any run of characters in one folder name),
   `?` (one character), `[abc]`, `[a-z]` and `[!abc]` (one of a set), `{a,b}`
   (either, nested and across folders), `**` as a whole folder name (any
   number of folders, none included) and `\` before a character to take it
   as it is (on Windows `\` separates folders instead). Like a shell, `*`,
   `?` and `**` never match a name that starts with a dot unless the
   pattern's name starts with one. */

import type { Dirent } from 'node:fs';
import { readdir, stat } from 'node:fs/promises';
import { join, resolve } from 'node:path';

/** True when the pattern holds a character a glob gives a meaning to. */
export function isGlob(pattern: string, windows = false): boolean {
  const special = windows ? /[*?[{]/ : /(^|[^\\])[*?[{]/;
  return special.test(pattern);
}

/** Expands `{a,b}` groups into every pattern they stand for, in order. */
export function expandBraces(pattern: string): string[] {
  const open = findOpenBrace(pattern);
  if (open < 0) return [pattern];
  let depth = 0;
  const commas: number[] = [];
  let close = -1;
  for (let i = open; i < pattern.length; i++) {
    const c = pattern[i];
    if (c === '\\') {
      i++;
      continue;
    }
    if (c === '{') depth++;
    else if (c === '}') {
      depth--;
      if (depth === 0) {
        close = i;
        break;
      }
    } else if (c === ',' && depth === 1) commas.push(i);
  }
  // An unclosed brace or one with no comma is taken as it is.
  if (close < 0 || commas.length === 0) {
    const head = pattern.slice(0, open + 1);
    return expandBraces(pattern.slice(open + 1)).map(rest => `${head}${rest}`);
  }
  const before = pattern.slice(0, open);
  const after = pattern.slice(close + 1);
  const cuts = [open, ...commas, close];
  const out: string[] = [];
  for (let i = 0; i < cuts.length - 1; i++) {
    const part = pattern.slice((cuts[i] as number) + 1, cuts[i + 1]);
    out.push(...expandBraces(`${before}${part}${after}`));
  }
  return out;
}

function findOpenBrace(pattern: string): number {
  for (let i = 0; i < pattern.length; i++) {
    const c = pattern[i];
    if (c === '\\') i++;
    else if (c === '{') return i;
  }
  return -1;
}

/** A regular expression for one folder name of a pattern. */
export function segmentRegExp(segment: string): RegExp {
  let source = '';
  for (let i = 0; i < segment.length; i++) {
    const c = segment[i] as string;
    if (c === '\\' && i + 1 < segment.length) {
      source += escapeRegExp(segment[++i] as string);
    } else if (c === '*') {
      source += '[^/]*';
      while (segment[i + 1] === '*') i++;
    } else if (c === '?') {
      source += '[^/]';
    } else if (c === '[') {
      const end = segment.indexOf(']', i + 2);
      if (end < 0) {
        source += '\\[';
        continue;
      }
      let body = segment.slice(i + 1, end);
      const negated = body.startsWith('!') || body.startsWith('^');
      if (negated) body = body.slice(1);
      body = body.replace(/[\\\]^]/g, '\\$&');
      source += `[${negated ? '^' : ''}${body}]`;
      i = end;
    } else {
      source += escapeRegExp(c);
    }
  }
  return new RegExp(`^${source}$`, 'u');
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\/-]/g, '\\$&');
}

/** Removes the `\` escapes from a folder name without glob characters. */
function unescapeName(segment: string): string {
  return segment.replace(/\\(.)/g, '$1');
}

interface Segment {
  /** `**`: any number of folders. */
  globstar: boolean;
  /** The name as it is, when it holds no glob character. */
  literal?: string;
  match?: RegExp;
  /** The pattern's name starts with a dot, so it may match dot names. */
  dot: boolean;
}

function compile(segment: string): Segment {
  if (segment === '**') return { globstar: true, dot: false };
  if (!isGlob(segment))
    return { globstar: false, literal: unescapeName(segment), dot: true };
  return {
    globstar: false,
    match: segmentRegExp(segment),
    dot: segment.startsWith('.'),
  };
}

/** Splits a pattern at its first folder with a glob character: the folder
 *  to walk from and the names below it. */
export function splitPattern(
  pattern: string,
  windows = false
): { base: string; rest: string[] } {
  const normal = windows ? pattern.replace(/\\/g, '/') : pattern;
  const parts = normal.split('/');
  const base: string[] = [];
  let i = 0;
  // A leading empty part is the root of an absolute path.
  for (; i < parts.length; i++) {
    const part = parts[i] as string;
    if (isGlob(part, windows)) break;
    base.push(windows ? part : unescapeName(part));
  }
  return {
    base: base.length === 0 ? '.' : base.join('/') || '/',
    rest: parts.slice(i).filter(p => p !== ''),
  };
}

interface Entry {
  name: string;
  folder: boolean;
  /** A symbolic link. `**` never walks into a linked folder, so a link
   *  back up the tree cannot loop. */
  link: boolean;
}

async function list(folder: string): Promise<Entry[]> {
  let dirents: Dirent[];
  try {
    dirents = await readdir(folder, { withFileTypes: true });
  } catch {
    return [];
  }
  const out: Entry[] = [];
  for (const d of dirents) {
    const link = d.isSymbolicLink();
    let isFolder = d.isDirectory();
    if (link) {
      try {
        isFolder = (await stat(join(folder, d.name))).isDirectory();
      } catch {
        continue;
      }
    }
    out.push({ name: d.name, folder: isFolder, link });
  }
  return out;
}

/**
 * The files a glob pattern matches, as absolute paths, sorted and without
 * repeats. The pattern is read against `cwd`, with forward slashes (on
 * Windows backslashes separate folders too). Folders are never returned.
 */
export async function glob(
  pattern: string,
  cwd: string,
  windows = false
): Promise<string[]> {
  const found = new Set<string>();
  for (const one of expandBraces(pattern)) {
    const { base, rest } = splitPattern(one, windows);
    await walk(resolve(cwd, base), rest.map(compile), 0, found);
  }
  return [...found].sort(compareText);
}

async function walk(
  folder: string,
  segments: Segment[],
  at: number,
  found: Set<string>
): Promise<void> {
  const segment = segments[at];
  if (!segment) return;
  const last = at === segments.length - 1;
  if (segment.globstar) {
    // A pattern ending in `**` matches every file below.
    if (last) return everything(folder, found);
    // Zero folders: the next name is matched here; then one more folder.
    await walk(folder, segments, at + 1, found);
    for (const entry of await list(folder)) {
      if (!entry.folder || entry.link || entry.name.startsWith('.')) continue;
      await walk(join(folder, entry.name), segments, at, found);
    }
    return;
  }
  for (const entry of await list(folder)) {
    if (!matches(segment, entry.name)) continue;
    if (last) {
      if (!entry.folder) found.add(join(folder, entry.name));
    } else if (entry.folder) {
      await walk(join(folder, entry.name), segments, at + 1, found);
    }
  }
}

async function everything(folder: string, found: Set<string>): Promise<void> {
  for (const entry of await list(folder)) {
    if (entry.name.startsWith('.')) continue;
    if (!entry.folder) found.add(join(folder, entry.name));
    else if (!entry.link) await everything(join(folder, entry.name), found);
  }
}

function matches(segment: Segment, name: string): boolean {
  if (segment.literal !== undefined) return segment.literal === name;
  if (!segment.dot && name.startsWith('.')) return false;
  return segment.match?.test(name) ?? false;
}

/** Orders text by UTF-16 code units, the same in every runtime and locale. */
export function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}
