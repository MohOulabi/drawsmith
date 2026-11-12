import { fmt } from './format';

/*
 * SVG path data for icon glyphs: read into commands and numbers, and written
 * back scaled and moved into place. Only the path grammar is accepted
 * (command letters, numbers, separators), so whatever a host's icon set
 * holds, what reaches the SVG is numbers this code wrote itself.
 *
 * Placing a glyph is a uniform scale and a translation, which needs no
 * knowledge of the current point: absolute coordinates are scaled and
 * moved, relative ones only scaled, and an arc keeps its rotation and flags
 * with its radii scaled. So every command is kept as written, relative or
 * not, and the same input gives the same bytes in every engine.
 */

/** One command and its numbers, as many sets as were written. */
export interface PathCommand {
  /** The command letter as written: `M`, `l`, `A` and so on. */
  c: string;
  /** Its numbers, in sets of the command's arity (none for `Z`). */
  n: number[];
}

/** How many numbers one set of each command takes. */
const ARITY: Readonly<Record<string, number>> = {
  m: 2,
  l: 2,
  h: 1,
  v: 1,
  c: 6,
  s: 4,
  q: 4,
  t: 2,
  a: 7,
  z: 0,
};

/** Longest path data read, in characters. Glyphs are a few kilobytes at
 *  most; anything longer is not an icon. */
export const MAX_PATH_LENGTH = 32_768;

/** Most numbers read from one path. */
export const MAX_PATH_NUMBERS = 8_192;

const NUMBER = /[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/y;
const SPACE = /[\s,]*/y;

/**
 * The commands of `d`, or undefined when it is not path data, is longer
 * than `MAX_PATH_LENGTH`, holds more than `MAX_PATH_NUMBERS` numbers, does
 * not start with a move, or holds a number that is not finite.
 */
export function readPath(d: string): PathCommand[] | undefined {
  if (typeof d !== 'string' || d.length > MAX_PATH_LENGTH) return undefined;
  const out: PathCommand[] = [];
  let at = 0;
  let count = 0;
  const skip = (): void => {
    SPACE.lastIndex = at;
    SPACE.exec(d);
    at = SPACE.lastIndex;
  };
  const number = (): number | undefined => {
    NUMBER.lastIndex = at;
    const m = NUMBER.exec(d);
    if (!m) return undefined;
    at = NUMBER.lastIndex;
    const v = Number(m[0]);
    return Number.isFinite(v) ? v : undefined;
  };
  /* An arc's flags are single digits and may be written with nothing
     between them and the next number (`a2 2 0 011 1`). */
  const flag = (): number | undefined => {
    const ch = d[at];
    if (ch !== '0' && ch !== '1') return undefined;
    at++;
    return ch === '1' ? 1 : 0;
  };
  skip();
  while (at < d.length) {
    const c = d[at] as string;
    const arity = ARITY[c.toLowerCase()];
    if (arity === undefined) return undefined;
    if (out.length === 0 && c.toLowerCase() !== 'm') return undefined;
    at++;
    skip();
    const n: number[] = [];
    if (arity > 0) {
      /* One set at least, then as many more as follow. */
      for (;;) {
        for (let k = 0; k < arity; k++) {
          const v =
            c.toLowerCase() === 'a' && (k === 3 || k === 4) ? flag() : number();
          if (v === undefined) return undefined;
          n.push(v);
          skip();
        }
        count += arity;
        if (count > MAX_PATH_NUMBERS) return undefined;
        NUMBER.lastIndex = at;
        if (!NUMBER.test(d)) break;
      }
    }
    out.push({ c, n });
  }
  return out.length > 0 ? out : undefined;
}

/**
 * `commands` scaled by `k` and moved by `dx`, `dy`, written as path data.
 * Every number goes through `fmt`. A leading relative move is absolute, as
 * SVG reads it.
 */
export function writePath(
  commands: readonly PathCommand[],
  k: number,
  dx: number,
  dy: number
): string {
  const parts: string[] = [];
  commands.forEach(({ c, n }, i) => {
    const lower = c.toLowerCase();
    const arity = ARITY[lower] ?? 0;
    /* SVG reads the first pair of a path's first `m` as absolute and the
       pairs after it as relative lines. */
    const leading = i === 0 && c === 'm';
    const abs = c !== lower || leading;
    const nums: string[] = [];
    for (let j = 0; j < n.length; j++) {
      const v = n[j] as number;
      const slot = arity > 0 ? j % arity : 0;
      const absHere = leading ? j < 2 : abs;
      let out: number;
      if (lower === 'a' && slot >= 2 && slot <= 4) out = v;
      else if (lower === 'h') out = absHere ? v * k + dx : v * k;
      else if (lower === 'v') out = absHere ? v * k + dy : v * k;
      else if (lower === 'a' && slot < 2) out = v * k;
      else {
        const isX = lower === 'a' ? slot === 5 : slot % 2 === 0;
        out = absHere ? v * k + (isX ? dx : dy) : v * k;
      }
      nums.push(fmt(out));
    }
    if (leading && n.length > 2)
      parts.push(
        `M${nums.slice(0, 2).join(' ')}`,
        `l${nums.slice(2).join(' ')}`
      );
    else parts.push(`${leading ? 'M' : c}${nums.join(' ')}`);
  });
  return parts.join(' ');
}
