/* SVG path data read into its commands and their numbers, on its own so
   that a module drawing a path can read one without the outline code that
   flattens it. Imports nothing. */

const NUMBER_RE = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/;

/** Splits path data into commands and their numbers. Undefined when the
 *  data is not valid path data. */
export function pathTokens(
  d: string
): { cmd: string; args: number[] }[] | undefined {
  const out: { cmd: string; args: number[] }[] = [];
  let i = 0;
  let current: { cmd: string; args: number[] } | undefined;
  while (i < d.length) {
    const ch = d[i] as string;
    if (ch === ' ' || ch === ',' || ch === '\n' || ch === '\t' || ch === '\r') {
      i++;
      continue;
    }
    if (/[MmLlHhVvCcSsQqTtAaZz]/.test(ch)) {
      current = { cmd: ch, args: [] };
      out.push(current);
      i++;
      continue;
    }
    if (!current) return undefined;
    // Arc flags may be written as single digits with nothing between them.
    const upper = current.cmd.toUpperCase();
    const slot = current.args.length % 7;
    if (
      upper === 'A' &&
      (slot === 3 || slot === 4) &&
      (ch === '0' || ch === '1')
    ) {
      current.args.push(ch === '1' ? 1 : 0);
      i++;
      continue;
    }
    const m = NUMBER_RE.exec(d.slice(i));
    if (!m) return undefined;
    current.args.push(Number(m[0]));
    i += m[0].length;
  }
  return out;
}
