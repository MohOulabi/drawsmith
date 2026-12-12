/* Inputs and outputs: patterns to files, what kind each file is, the name
   of what is written for it, and writing it. */

import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { basename, dirname, join, relative, resolve, sep } from 'node:path';
import { compareText, glob, isGlob } from './glob';
import type { FileReport } from './report';

/** What a file can hold: Mermaid, a document, a file of pages
 *  (`drawsmith`, the format of a `.drawsmith` file), or a draw.io file or
 *  PlantUML, which only `convert` reads. A `.json` file or standard input
 *  holding a file of pages is read as one too. */
export const INPUT_FORMATS = [
  'mermaid',
  'json',
  'drawio',
  'plantuml',
  'drawsmith',
] as const;

/** What a file holds, by its name or by `--from`. */
export type InputFormat = (typeof INPUT_FORMATS)[number];

/** One input: a file, or standard input. */
export interface Input {
  /** As shown in messages: relative to the working folder with forward
   *  slashes, or `-`. */
  shown: string;
  /** The absolute path; absent for standard input. */
  path?: string;
  /** Absent when the name says nothing (standard input, or an unknown
   *  extension). */
  kind?: InputFormat;
  /** The name without its extension: `flow` for `flow.drawsmith.json`. */
  stem: string;
}

/** What the command needs from the world outside, so tests can stand in. */
export interface CliIo {
  /** The folder relative paths are read against. */
  cwd: string;
  /** Whether the GITHUB_ACTIONS variable is set. */
  githubActions: boolean;
  /** Whether paths use backslashes. */
  windows: boolean;
  readStdin(): Promise<string>;
  stdout(chunk: string | Uint8Array): void;
  stderr(text: string): void;
}

const EXTENSIONS: readonly [string, InputFormat][] = [
  ['.drawsmith.json', 'json'],
  ['.drawsmith', 'drawsmith'],
  ['.json', 'json'],
  ['.mermaid', 'mermaid'],
  ['.mmd', 'mermaid'],
  ['.drawio.xml', 'drawio'],
  ['.drawio', 'drawio'],
  ['.xml', 'drawio'],
  ['.puml', 'plantuml'],
  ['.plantuml', 'plantuml'],
  ['.pu', 'plantuml'],
];

/** The kind of a file by its name, if the name says. */
export function kindOf(name: string): InputFormat | undefined {
  const lower = name.toLowerCase();
  return EXTENSIONS.find(([ext]) => lower.endsWith(ext))?.[1];
}

/** The name without the extension that gave its kind. */
export function stemOf(name: string): string {
  const base = basename(name);
  const lower = base.toLowerCase();
  const ext = EXTENSIONS.find(([e]) => lower.endsWith(e))?.[0];
  if (ext && base.length > ext.length) return base.slice(0, -ext.length);
  const dot = base.lastIndexOf('.');
  return dot > 0 ? base.slice(0, dot) : base;
}

/** A path as messages show it: relative to `cwd`, forward slashes. */
export function shownPath(path: string, cwd: string): string {
  const rel = relative(cwd, path);
  return (rel === '' ? '.' : rel).split(sep).join('/');
}

/** Reads every argument into inputs, sorted by their shown names, with
 *  standard input first. A pattern that matches nothing is a failed
 *  report of its own. */
export async function collectInputs(
  args: readonly string[],
  io: Pick<CliIo, 'cwd' | 'windows'>
): Promise<{ inputs: Input[]; unmatched: FileReport[] }> {
  const byPath = new Map<string, Input>();
  const unmatched: FileReport[] = [];
  let stdin = false;
  for (const arg of args) {
    if (arg === '-') {
      stdin = true;
      continue;
    }
    if (isGlob(arg, io.windows)) {
      const found = await glob(arg, io.cwd, io.windows);
      if (found.length === 0)
        unmatched.push({
          file: arg,
          status: 'failed',
          outputs: [],
          problems: [
            {
              severity: 'error',
              code: 'no-match',
              message: 'No files match this pattern.',
            },
          ],
        });
      for (const path of found) byPath.set(path, inputFor(path, io.cwd));
    } else {
      const path = resolve(io.cwd, arg);
      byPath.set(path, inputFor(path, io.cwd));
    }
  }
  const inputs = [...byPath.values()].sort((a, b) =>
    compareText(a.shown, b.shown)
  );
  if (stdin) inputs.unshift({ shown: '-', stem: 'stdin' });
  return { inputs, unmatched };
}

function inputFor(path: string, cwd: string): Input {
  const kind = kindOf(path);
  return {
    shown: shownPath(path, cwd),
    path,
    ...(kind ? { kind } : {}),
    stem: stemOf(path),
  };
}

/** The deepest folder that holds every file input, so outputs under
 *  `--out` keep the folders below it. */
export function commonFolder(inputs: readonly Input[]): string | undefined {
  let common: string[] | undefined;
  for (const input of inputs) {
    if (!input.path) continue;
    const parts = dirname(input.path).split(sep);
    if (!common) {
      common = parts;
      continue;
    }
    let i = 0;
    while (i < common.length && i < parts.length && common[i] === parts[i]) i++;
    common = common.slice(0, i);
  }
  if (!common) return undefined;
  return common.join(sep) || sep;
}

/**
 * Where the output for an input goes: beside it, or under `out` keeping
 * its folders below `base`. `name` is the file name to write.
 */
export function outputPath(
  input: Input,
  name: string,
  out: string | undefined,
  base: string | undefined,
  cwd: string
): string {
  if (out === undefined || !input.path)
    return join(input.path ? dirname(input.path) : cwd, name);
  const below = base ? relative(base, dirname(input.path)) : '';
  return join(resolve(cwd, out), below, name);
}

/** Reads a file or standard input as text, without a byte order mark. */
export async function readInput(input: Input, io: CliIo): Promise<string> {
  const text = input.path
    ? await readFile(input.path, 'utf8')
    : await io.readStdin();
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

/** A file system error in a few words, without the path the runtime puts
 *  in its message, so no absolute path reaches the output. */
export function systemReason(error: unknown): string {
  const code = (error as { code?: unknown } | null)?.code;
  if (code === 'ENOENT') return 'no such file or folder';
  if (code === 'EISDIR') return 'it is a folder';
  if (code === 'ENOTDIR') return 'a part of the path is a file, not a folder';
  if (code === 'EACCES' || code === 'EPERM') return 'permission denied';
  if (code === 'EEXIST') return 'something is already there';
  if (code === 'ENOSPC') return 'no space left on the device';
  return typeof code === 'string' ? code : 'an unknown error';
}

/** Why a file could not be read, in plain words. */
export function readFailure(error: unknown): string {
  const code = (error as { code?: unknown } | null)?.code;
  if (code === 'ENOENT') return 'The file does not exist.';
  if (code === 'EISDIR') return 'This is a folder, not a file.';
  return `The file cannot be read: ${systemReason(error)}.`;
}

/** Writes a file, making its folder first. */
export async function writeOutput(
  path: string,
  data: string | Uint8Array
): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, data);
}

/** Whether something already exists at a path. */
export async function exists(path: string): Promise<boolean> {
  try {
    await stat(path);
    return true;
  } catch {
    return false;
  }
}

/**
 * Hands out output paths and refuses two kinds of mistake: writing over an
 * input (outside `layout --write`, which is the point of it) and two inputs
 * writing to the same file. Paths are compared by their absolute form and
 * without case, so outputs that would collide on Windows or macOS are
 * refused everywhere.
 */
export class OutputPlan {
  private readonly inputs: Set<string>;
  private readonly claimed = new Map<string, string>();

  constructor(inputs: readonly Input[]) {
    this.inputs = new Set(inputs.flatMap(i => (i.path ? [key(i.path)] : [])));
  }

  /** Undefined when the path is free; otherwise why it is not. */
  claim(
    path: string,
    by: Input,
    cwd: string
  ): { code: string; message: string } | undefined {
    const k = key(path);
    if (this.inputs.has(k))
      return {
        code: 'overwrites-input',
        message: `Not written: ${shownPath(path, cwd)} is one of the inputs.`,
      };
    const other = this.claimed.get(k);
    if (other !== undefined)
      return {
        code: 'output-clash',
        message: `Not written: ${shownPath(path, cwd)} is already written for ${other}.`,
      };
    this.claimed.set(k, by.shown);
    return undefined;
  }
}

function key(path: string): string {
  return resolve(path).toLowerCase();
}
