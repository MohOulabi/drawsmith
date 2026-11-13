/* The slots and states registry/README.md promises a host, against the
   registry's source: each slot is written where a part sets it, and each
   state the registry's own code sets is written in the part's file. The
   editor page's check holds the same table against the page as drawn. */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { readSlotTable } from './lib/registry-slots';

const SOURCE = join(import.meta.dirname, '..', 'registry', 'src');

function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry =>
    entry.isDirectory()
      ? walk(join(dir, entry.name))
      : entry.name.endsWith('.tsx')
        ? [join(dir, entry.name)]
        : []
  );
}

const files = walk(SOURCE).map(path => ({
  path,
  text: readFileSync(path, 'utf8'),
}));

/** The files that export a component of this name. */
function filesOf(part: string): string[] {
  const exported = new RegExp(`export function ${part}\\b`);
  return files.filter(f => exported.test(f.text)).map(f => f.text);
}

const rows = readSlotTable();

describe('the slots and states in registry/README.md', () => {
  it('reads a row: its parts, its slot, and each state with its values', () => {
    const [row] = readSlotTable(
      [
        '### Slots and states',
        '| Part | `data-slot` | States | Says which |',
        '| `Some`, `Other` | `some-row` | `data-state=open\\|closed` (a frame), `data-x` (Radix), `data-y` | `data-id` |',
      ].join('\n')
    );
    expect(row).toEqual({
      parts: ['Some', 'Other'],
      slot: 'some-row',
      primitive: false,
      states: [
        { attribute: 'data-state', values: ['open', 'closed'], library: false },
        { attribute: 'data-x', values: [], library: true },
        { attribute: 'data-y', values: [], library: false },
      ],
    });
  });

  it('has a table to hold', () => {
    expect(rows.length).toBeGreaterThan(60);
    expect(new Set(rows.map(r => r.slot)).size).toBe(rows.length);
  });

  it('names parts the registry exports', () => {
    for (const row of rows)
      for (const part of row.parts)
        expect(filesOf(part), `${part}, for ${row.slot}`).not.toEqual([]);
  });

  it('has every slot written in the source', () => {
    for (const row of rows)
      expect(
        files.some(f => f.text.includes(`data-slot='${row.slot}'`)),
        row.slot
      ).toBe(true);
  });

  it("has every state the registry sets written in its part's file", () => {
    for (const row of rows) {
      const texts = row.parts.flatMap(filesOf);
      for (const state of row.states) {
        if (state.library) continue;
        const where = `${row.slot} ${state.attribute}`;
        expect(
          texts.some(t => t.includes(state.attribute)),
          where
        ).toBe(true);
        for (const value of state.values)
          expect(
            texts.some(t => t.includes(`'${value}'`)),
            `${where}=${value}`
          ).toBe(true);
      }
    }
  });
});
