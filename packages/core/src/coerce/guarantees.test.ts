import { describe, expect, it } from 'vitest';

import { here, listFiles, readText } from '../schema/test-files';
import { OBJECT_TYPES } from '../schema/test-keys';
import { validateDoc } from '../schema/validate';
import { coerceDoc } from './coerce';
import {
  DOC,
  DOC_ICON,
  EDGE,
  EDGE_STYLE,
  GROUP,
  GROUP_LAYOUT,
  GROUP_STYLE,
  ICON_PATH,
  NODE,
  NODE_STYLE,
  NOTATION,
  TEXT_RUN,
} from './fields';
import { LIST_FIELDS, mulberry32, validDoc, withBadItems } from './test-docs';

/* The promises coerceDoc makes about valid input: it comes back unchanged,
   with no notes, and coercing twice changes nothing. */

const FIXTURES = listFiles(here('../schema/fixtures/valid'), '.json').map(
  file =>
    [file.slice(file.lastIndexOf('/') + 1), readText(file)] as [string, string]
);

const rand = mulberry32(20261112);
const GENERATED = Array.from({ length: 1_500 }, () =>
  validDoc(rand, 12, {
    angles: true,
    spacing: true,
    backdrops: true,
    folds: true,
    icons: true,
    notation: true,
    opacity: true,
    regions: true,
    shadows: true,
    outlines: true,
    gradients: true,
    stacks: true,
    runs: true,
    rails: true,
  })
);

function roundTrips(doc: unknown): void {
  const before = JSON.stringify(doc);
  const result = coerceDoc(doc);
  expect(result.notes).toEqual([]);
  expect(result.doc).toEqual(doc);
  // Same keys in the same order, so the bytes match too.
  expect(JSON.stringify(result.doc)).toBe(before);
  // The input is not touched, and the output shares nothing with it.
  expect(JSON.stringify(doc)).toBe(before);
  expect(result.doc).not.toBe(doc);
}

// The generated documents take a few seconds, more on a busy machine.
describe('a valid document comes back unchanged', { timeout: 60_000 }, () => {
  it.each(FIXTURES)('%s', (_, text) => {
    const doc: unknown = JSON.parse(text);
    expect(validateDoc(doc).ok).toBe(true);
    roundTrips(doc);
  });

  it('for generated documents', () => {
    for (const doc of GENERATED) {
      const valid = validateDoc(doc);
      expect(valid.ok ? [] : valid.issues).toEqual([]);
      roundTrips(doc);
    }
  });

  it('the generated documents use every field of the format', () => {
    const used = new Set<string>();
    const note = (type: string, o: unknown) => {
      if (o && typeof o === 'object' && !Array.isArray(o))
        for (const k of Object.keys(o)) used.add(`${type}.${k}`);
    };
    for (const doc of GENERATED) {
      note('DiagramDoc', doc);
      note('Notation', doc.notation);
      for (const icon of doc.icons ?? []) {
        note('DocIcon', icon);
        for (const p of icon.paths) note('IconPath', p);
      }
      const runs = (list: readonly object[] | undefined) => {
        for (const r of list ?? []) note('TextRun', r);
      };
      for (const n of doc.nodes) {
        runs(n.labelRuns);
        note('DiagramNode', n);
        note('NodeStyle', n.style);
        note('Padding', n.style?.padding);
        note('MessageRange', n.messageRange);
        for (const b of n.branches ?? []) note('FragmentBranch', b);
      }
      for (const e of doc.edges) {
        runs(e.labelRuns);
        runs(e.fromLabelRuns);
        runs(e.toLabelRuns);
        note('DiagramEdge', e);
        note('EdgeStyle', e.style);
        for (const p of e.waypoints ?? []) note('Point', p);
      }
      for (const g of doc.groups ?? []) {
        runs(g.labelRuns);
        note('DiagramGroup', g);
        note('GroupStyle', g.style);
        note('GroupLayout', g.layout);
      }
    }
    const missing = OBJECT_TYPES.flatMap(([type, keys]) =>
      keys.filter(k => !used.has(`${type}.${k}`)).map(k => `${type}.${k}`)
    );
    expect(missing).toEqual([]);
  });
});

describe('coercion is idempotent and deterministic', () => {
  it('coercing the output again changes nothing', () => {
    for (const doc of GENERATED.slice(0, 300)) {
      const once = coerceDoc(doc).doc;
      const twice = coerceDoc(once);
      expect(twice.notes).toEqual([]);
      expect(JSON.stringify(twice.doc)).toBe(JSON.stringify(once));
    }
  });

  it('so it does, with a valid document, for bad items in every list field', () => {
    const spoil = mulberry32(20261212);
    for (const doc of GENERATED) {
      const once = coerceDoc(withBadItems(spoil, doc)).doc;
      const valid = validateDoc(once);
      expect(valid.ok ? [] : valid.issues).toEqual([]);
      const twice = coerceDoc(once);
      expect(twice.notes).toEqual([]);
      expect(JSON.stringify(twice.doc)).toBe(JSON.stringify(once));
    }
  });

  it('the bad items reach every list field of the format', () => {
    const lists = new Set<string>();
    for (const spec of [
      DOC,
      NODE,
      EDGE,
      GROUP,
      DOC_ICON,
      NODE_STYLE,
      EDGE_STYLE,
      GROUP_STYLE,
      GROUP_LAYOUT,
      ICON_PATH,
      NOTATION,
      TEXT_RUN,
    ])
      for (const [key, read] of Object.entries(spec))
        if (read.list) lists.add(key);
    // `compartments` is a list of rows, read as one value when lifted.
    expect(LIST_FIELDS).toEqual(expect.arrayContaining([...lists]));
    expect(LIST_FIELDS).toContain('compartments');
  });

  it('the same input gives the same bytes', () => {
    const input = {
      nodes: [{ id: 'a' }, { id: 'a' }, {}, { label: 7, shape: 'blob' }],
      edges: ['a -> a', { source: 'a', target: 'nope' }, ['a', 'a']],
    };
    const first = JSON.stringify(coerceDoc(input));
    for (let i = 0; i < 5; i++)
      expect(JSON.stringify(coerceDoc(JSON.parse(JSON.stringify(input))))).toBe(
        first
      );
  });
});

describe('the field specs match the schema', () => {
  const SPECS: Record<string, object> = {
    DiagramDoc: DOC,
    DiagramNode: NODE,
    DiagramEdge: EDGE,
    DiagramGroup: GROUP,
    NodeStyle: NODE_STYLE,
    EdgeStyle: EDGE_STYLE,
    GroupStyle: GROUP_STYLE,
    GroupLayout: GROUP_LAYOUT,
    DocIcon: DOC_ICON,
    Notation: NOTATION,
    IconPath: ICON_PATH,
    TextRun: TEXT_RUN,
  };
  it.each(Object.entries(SPECS))('%s', (type, spec) => {
    const keys = OBJECT_TYPES.find(([t]) => t === type)?.[1] ?? [];
    expect(Object.keys(spec).sort()).toEqual([...keys].sort());
  });
});
