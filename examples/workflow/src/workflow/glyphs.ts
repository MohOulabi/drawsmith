// Each type's icon as a shape's parts, so a picture of a workflow (SVG,
// PNG) draws on each step what its card shows on screen. The paths are
// the registry's icons (`PlayIcon`, `CodeIcon`, `BranchIcon`,
// `HistoryIcon`, `StopIcon`), drawn on their 20-unit grid; the page's
// check holds them equal to the icons the cards draw.

import type { ShapePart } from '@drawsmith/core';
import type { StepTypeName } from './step-types';

/** One path of an icon: stroked, or filled when `solid`. */
interface GlyphPath {
  d: string;
  solid?: boolean;
}

/** An icon: its paths, and whether it turns round in a page that reads
 *  from the right, as the registry's `mirror` icons do. */
interface Glyph {
  paths: readonly GlyphPath[];
  mirror?: boolean;
}

export const STEP_TYPE_GLYPHS: Record<StepTypeName, Glyph> = {
  trigger: { paths: [{ d: 'M6.3 4.2L15.5 10L6.3 15.8Z' }] },
  action: {
    paths: [{ d: 'M7.2 5.5L2.7 10L7.2 14.5M12.8 5.5L17.3 10L12.8 14.5' }],
  },
  condition: {
    paths: [{ d: 'M2.5 10H7.5L11.5 5.5H17.5M7.5 10L11.5 14.5H17.5' }],
    mirror: true,
  },
  wait: {
    paths: [
      { d: 'M3.3 10A6.7 6.7 0 1 0 5.3 5.2' },
      { d: 'M3.3 2.8V7.2H7.7' },
      { d: 'M10 6.3V10.4L12.7 12' },
    ],
  },
  end: {
    paths: [
      { d: 'M10 2.8A7.2 7.2 0 1 1 9.99 2.8Z' },
      { d: 'M7.4 7.4H12.6V12.6H7.4Z', solid: true },
    ],
  },
};

/** The grid the icons are drawn on. */
const GRID = 20;

/** Two decimals, as the scene writes numbers. */
function num(n: number): string {
  return String(Math.round(n * 100) / 100);
}

/**
 * Path data on the icon grid (absolute M, L, H, V, A and Z, as the icons
 * are written) placed at `x`, `y` and `size` units square, and turned
 * round left to right when `flip`.
 */
export function placePath(
  d: string,
  x: number,
  y: number,
  size: number,
  flip: boolean
): string {
  const k = size / GRID;
  const tokens = d.match(/[A-Za-z]|-?\d*\.?\d+/g) ?? [];
  const out: string[] = [];
  const at = (px: number): number => x + (flip ? GRID - px : px) * k;
  let i = 0;
  const next = (): number => Number(tokens[i++]);
  while (i < tokens.length) {
    const c = tokens[i++] as string;
    if (c === 'M' || c === 'L')
      out.push(`${c}${num(at(next()))} ${num(y + next() * k)}`);
    else if (c === 'H') out.push(`H${num(at(next()))}`);
    else if (c === 'V') out.push(`V${num(y + next() * k)}`);
    else if (c === 'A') {
      const rx = next() * k;
      const ry = next() * k;
      const turn = next();
      const large = next();
      const sweep = next();
      out.push(
        `A${num(rx)} ${num(ry)} ${num(turn)} ${large} ${flip ? 1 - sweep : sweep} ${num(at(next()))} ${num(y + next() * k)}`
      );
    } else if (c === 'Z') out.push('Z');
  }
  return out.join('');
}

/** The icon of `type` as parts, `size` units square at `x`, `y`; turned
 *  round in a page that reads from the right when the icon is one that
 *  turns. */
export function glyphParts(
  stepType: StepTypeName,
  x: number,
  y: number,
  size: number,
  rtl: boolean
): ShapePart[] {
  const glyph = STEP_TYPE_GLYPHS[stepType];
  const flip = rtl && glyph.mirror === true;
  return glyph.paths.map(p => ({
    type: 'path',
    d: placePath(p.d, x, y, size, flip),
    paint: p.solid ? 'solid' : 'line',
  }));
}
