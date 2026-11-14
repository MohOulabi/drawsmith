/**
 * Mermaid node shapes to the document's shapes. Most have an exact
 * counterpart. The rest are drawn as the nearest shape and reported as
 * approximate; a shape name Mermaid does not have is reported as unknown.
 */
import type { BuiltinShape } from '../model/types';

/** A mapped shape. `approx` names the Mermaid shape when the document draws
 *  something close to it rather than the same thing. */
export interface MappedShape {
  shape: BuiltinShape;
  approx?: string;
}

/** Bracket shapes, keyed by opener and closer. */
const BRACKETS: Record<string, MappedShape> = {
  '[]': { shape: 'rect' },
  '()': { shape: 'round' },
  '([])': { shape: 'stadium' },
  '[[]]': { shape: 'predefined' },
  '[()]': { shape: 'cylinder' },
  '(())': { shape: 'circle' },
  '((()))': { shape: 'circle', approx: 'double circle' },
  '{}': { shape: 'diamond' },
  '{{}}': { shape: 'hexagon' },
  '>]': { shape: 'receiveSignal' },
  '[//]': { shape: 'parallelogram' },
  '[\\\\]': { shape: 'parallelogram', approx: 'left-leaning parallelogram' },
  '[/\\]': { shape: 'trapezoid' },
  '[\\/]': { shape: 'manualOp' },
};

export function bracketShape(open: string, close: string): MappedShape {
  return BRACKETS[open + close] ?? { shape: 'rect' };
}

/**
 * Mermaid 11 `@{ shape: ... }` names and their aliases. A name followed by
 * `~` maps approximately.
 */
const NAMES: [BuiltinShape, string][] = [
  ['rect', 'rect rectangle proc process'],
  [
    'rect',
    '~lin-rect ~lined-rectangle ~lin-proc ~lined-process ~shaded-process ~div-rect ~divided-rectangle ~div-proc ~divided-process ~tag-rect ~tagged-rectangle ~tag-proc ~tagged-process ~st-rect ~stacked-rectangle ~processes ~procs ~notch-pent ~notched-pentagon ~loop-limit ~bolt ~com-link ~lightning-bolt',
  ],
  ['text', 'text'],
  ['round', 'rounded event'],
  ['stadium', 'stadium pill terminal'],
  ['predefined', 'fr-rect framed-rectangle subproc subprocess subroutine'],
  ['cylinder', 'cyl cylinder database db ~lin-cyl ~lined-cylinder ~disk'],
  [
    'circle',
    'circle circ ~dbl-circ ~double-circle ~sm-circ ~small-circle ~start ~f-circ ~filled-circle ~junction',
  ],
  ['final', 'fr-circ framed-circle stop'],
  ['receiveSignal', 'odd'],
  ['diamond', 'diam diamond decision question'],
  ['hexagon', 'hex hexagon prepare'],
  ['parallelogram', 'lean-r lean-right in-out ~lean-l ~lean-left ~out-in'],
  ['trapezoid', 'trap-b trapezoid trapezoid-bottom priority'],
  ['manualOp', 'trap-t trapezoid-top inv-trapezoid manual'],
  [
    'document',
    'doc document ~lin-doc ~lined-document ~tag-doc ~tagged-document',
  ],
  ['multiDoc', 'docs documents st-doc stacked-document'],
  ['queue', 'das h-cyl horizontal-cylinder'],
  ['delay', 'delay half-rounded-rectangle'],
  ['display', 'curv-trap curved-trapezoid display'],
  ['manualInput', 'sl-rect sloped-rectangle manual-input'],
  ['triangle', 'tri triangle extract'],
  ['merge', 'flip-tri flipped-triangle manual-file'],
  ['card', 'notch-rect notched-rectangle card'],
  ['tape', 'flag paper-tape'],
  ['storedData', 'bow-rect bow-tie-rectangle stored-data'],
  ['internalStorage', 'win-pane window-pane internal-storage'],
  ['summing', 'cross-circ crossed-circle summary'],
  ['hourglass', 'hourglass collate'],
  ['bar', 'fork join'],
  ['note', '~brace ~brace-l ~brace-r ~braces ~comment'],
  ['cloud', 'cloud'],
];

let names: Map<string, MappedShape> | undefined;

/** The shape for a Mermaid 11 shape name, any case, or null when Mermaid
 *  has no such shape. */
export function namedShape(name: string): MappedShape | null {
  if (!names) {
    names = new Map();
    for (const [shape, list] of NAMES)
      for (const word of list.split(' ')) {
        const approx = word.startsWith('~');
        const key = approx ? word.slice(1) : word;
        names.set(key, approx ? { shape, approx: key } : { shape });
      }
  }
  return names.get(name.trim().toLowerCase()) ?? null;
}
