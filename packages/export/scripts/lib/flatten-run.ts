// The flattener over a list of SVGs, hashed. Pure: it is bundled once and
// run unchanged in Node, Bun and Chrome by the determinism check.
import {
  type FlattenSvgOptions,
  flattenSvg,
} from '../../src/flatten/flatten.ts';

export interface FlattenInput {
  name: string;
  svg: string;
  options: FlattenSvgOptions;
}

export interface FlattenRun {
  inputs: number;
  bytes: number;
  /** Over every flat SVG, in order. */
  hash: string;
  /** One hash per input, to find the one that differs. */
  perInput: string[];
}

/** FNV-1a over UTF-16 code units, as 8 hex digits. */
function hash(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++)
    h = Math.imul(h ^ s.charCodeAt(i), 0x01000193) >>> 0;
  return h.toString(16).padStart(8, '0');
}

export function runFlatten(inputs: FlattenInput[]): FlattenRun {
  const perInput: string[] = [];
  let all = '';
  for (const input of inputs) {
    const flat = flattenSvg(input.svg, input.options);
    perInput.push(hash(flat));
    all += flat;
  }
  return {
    inputs: inputs.length,
    bytes: all.length,
    hash: hash(all),
    perInput,
  };
}
