import type { CnFunction } from 'cn';
import { createCn } from 'cn/config';

/*
 * Joins class names and resolves Tailwind conflicts, the later class
 * winning. Lineweight's own scales are named here so they merge as what they
 * are: `text-ui` is a size and not a colour, `rounded-soft` is a corner and
 * `edge-line` a border width.
 */
export const cn: CnFunction = createCn({
  extend: {
    theme: {
      text: ['meta', 'ui', 'body', 'lead', 'h3', 'h2', 'h1'],
      radius: ['soft', 'round'],
    },
    classGroups: {
      'border-w': [{ edge: ['line', 'hand'] }],
      'outline-style': ['focus-ring', 'focus-ring-inset'],
    },
  },
});

export type { ClassValue } from 'cn';
