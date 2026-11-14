// A diagram's document as the page shows it beside its Mermaid: written
// the way a person writes a small document by hand, laid out for the
// width of the pane it is shown in. An element stands on one line where
// it fits; one that does not is written a field to a line, at a steady
// indent, so a value is never broken in the middle.

import type { DiagramDoc } from '@drawsmith/core';

/** A value as compact JSON, with a space after each colon and comma. */
function inline(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(inline).join(', ')}]`;
  if (value && typeof value === 'object')
    return `{ ${Object.entries(value)
      .map(([k, v]) => `${JSON.stringify(k)}: ${inline(v)}`)
      .join(', ')} }`;
  return JSON.stringify(value);
}

/** A document laid out, with the lines each element takes, by id. */
export interface DocLayout {
  text: string;
  /** For each node and edge, its first and last line, from 0. */
  lines: Map<string, [number, number]>;
}

/** A document as JSON text no wider than `width` characters where its
 *  values allow: see the file's comment. */
export function layDoc(
  doc: DiagramDoc | Record<string, unknown>,
  width: number
): DocLayout {
  const out: string[] = ['{'];
  const lines = new Map<string, [number, number]>();
  const entries = Object.entries(doc);
  entries.forEach(([key, value], k) => {
    const comma = k < entries.length - 1 ? ',' : '';
    if (!Array.isArray(value) || value.length === 0) {
      out.push(`  ${JSON.stringify(key)}: ${inline(value)}${comma}`);
      return;
    }
    out.push(`  ${JSON.stringify(key)}: [`);
    value.forEach((item, i) => {
      const end = i < value.length - 1 ? ',' : '';
      const start = out.length;
      const one = `    ${inline(item)}${end}`;
      if (one.length <= width || !item || typeof item !== 'object')
        out.push(one);
      else {
        out.push('    {');
        const fields = Object.entries(item);
        fields.forEach(([k2, v2], j) => {
          const c = j < fields.length - 1 ? ',' : '';
          out.push(`      ${JSON.stringify(k2)}: ${inline(v2)}${c}`);
        });
        out.push(`    }${end}`);
      }
      const id = (item as { id?: unknown }).id;
      if (typeof id === 'string') lines.set(id, [start, out.length - 1]);
    });
    out.push(`  ]${comma}`);
  });
  out.push('}');
  return { text: out.join('\n'), lines };
}

/** The first `most` lines of a text, and how many more it has. */
export function opening(
  text: string,
  most: number
): { text: string; more: number } {
  const lines = text.split('\n');
  if (lines.length <= most + 2) return { text, more: 0 };
  return {
    text: lines.slice(0, most).join('\n'),
    more: lines.length - most,
  };
}

/** How many characters of code each pane holds, at the page's code size:
 *  measured from the panes at 1440 wide and on a phone, with room left
 *  for the pane's padding and line numbers. */
export const PANE_WIDTH = {
  stage: 44,
  render: 72,
  kinds: 60,
  arabic: 54,
  phone: 38,
  phoneNumbered: 34,
} as const;
