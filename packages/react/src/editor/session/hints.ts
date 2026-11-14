// The words near the pointer over a selected line's handles: over an end
// handle, how that end is held ("On the right side", "Fixed at 30% of the
// right side", "Automatic"); over a bend handle, how many bends a person
// set; each with its way back beside it. Nothing over a bend handle of a
// line with no bends set, and nothing while a press is down.

import type { DiagramDoc, Point } from '@drawsmith/core';
import { lookup } from '@drawsmith/core/edit';
import type { Labels } from '../labels';
import { bendWords, endWords } from './ends';
import type { Target } from './gestures';
import type { PointerHint } from './overlay';

/** What the handle under the pointer names, for `target` under the
 *  pointer at `at`; null over anything else. */
export function hintAt(
  doc: DiagramDoc,
  target: Target | null,
  at: Point | null,
  labels: Labels
): PointerHint | null {
  if (!target || !at) return null;
  if (target.kind !== 'end' && (target.kind !== 'bend' || target.middle))
    return null;
  const found = lookup(doc, target.id);
  if (found?.kind !== 'edge') return null;
  const words =
    target.kind === 'end'
      ? endWords(found.el, target.end, labels)
      : bendWords(found.el, labels);
  return words ? { x: at.x, y: at.y, ...words } : null;
}

/** Which handle a target is, so a hint stays where it first showed while
 *  the pointer moves over the same handle. */
export function hintKey(target: Target | null): string {
  if (target?.kind === 'end') return `end\n${target.id}\n${target.end}`;
  if (target?.kind === 'bend') return `bend\n${target.id}\n${target.index}`;
  return '';
}
