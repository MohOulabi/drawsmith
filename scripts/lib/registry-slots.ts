/* The table of the registry's slots and states, read from
   registry/README.md, for the test that holds the source to it and for the
   editor page's check that holds the page to it. */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/** A state a slot has: an attribute, and the values it takes when it is
 *  written with values (empty when it is present or absent). */
export interface SlotState {
  readonly attribute: string;
  readonly values: readonly string[];
  /** Set by the library the part is drawn with, not by the registry's
   *  own code. */
  readonly library: boolean;
}

/** One row of the table. */
export interface SlotRow {
  /** The components named in the row's first cell. */
  readonly parts: readonly string[];
  readonly slot: string;
  readonly states: readonly SlotState[];
  /** Set on the primitive the part is drawn with. */
  readonly primitive: boolean;
}

export const REGISTRY_README: string = join(
  import.meta.dirname,
  '..',
  '..',
  'registry',
  'README.md'
);

/** The rows of the table under "Slots and states". */
export function readSlotTable(text?: string): SlotRow[] {
  const source = text ?? readFileSync(REGISTRY_README, 'utf8');
  const at = source.indexOf('### Slots and states');
  if (at < 0) throw new Error('registry/README.md has no "Slots and states"');
  const rows: SlotRow[] = [];
  for (const line of source.slice(at).split('\n')) {
    if (!line.startsWith('| `')) continue;
    // Cells split on bars that are not escaped.
    const cells = line
      .slice(1, -1)
      .split(/(?<!\\)\|/)
      .map(c => c.trim().replaceAll('\\|', '|'));
    const [partCell = '', slotCell = '', stateCell = ''] = cells;
    const slot = /^`([a-z-]+)`$/.exec(slotCell)?.[1];
    if (!slot) throw new Error(`a row with no slot: ${line}`);
    const parts = [...partCell.matchAll(/`([A-Za-z]+)`/g)].map(
      m => m[1] as string
    );
    // Each state is a backticked attribute, with its values after `=`; a
    // library named in parentheses before the next state sets it.
    const tokens = [...stateCell.matchAll(/`(data-[a-z-]+)(?:=([a-z|-]+))?`/g)];
    const states = tokens.map((m, i): SlotState => {
      const end = tokens[i + 1]?.index ?? stateCell.length;
      const tail = stateCell.slice((m.index ?? 0) + m[0].length, end);
      return {
        attribute: m[1] as string,
        values: m[2] ? m[2].split('|') : [],
        library: /\((?:[^)]*\b)?(Radix|cmdk)\)/.test(tail),
      };
    });
    rows.push({
      parts,
      slot,
      states,
      primitive: partCell.includes("the primitive's"),
    });
  }
  return rows;
}
