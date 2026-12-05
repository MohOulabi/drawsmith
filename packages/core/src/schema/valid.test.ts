import { describe, expect, it } from 'vitest';

import { DIAGRAM_KINDS } from '../model/constants';
import { here, listFiles, readText } from './test-files';
import { OBJECT_TYPES } from './test-keys';
import { validateDoc } from './validate';

const FIXTURES = listFiles(here('fixtures/valid'), '.json');
const docs = FIXTURES.map(
  file =>
    [file.slice(file.lastIndexOf('/') + 1), JSON.parse(readText(file))] as [
      string,
      Record<string, unknown>,
    ]
);

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** Records `Type.key` for every key used, walking the document by type. */
function usedFields(doc: Obj, out: Set<string>): void {
  const note = (type: string, o: unknown) => {
    if (!isObj(o)) return;
    for (const k of Object.keys(o)) out.add(`${type}.${k}`);
  };
  const each = (v: unknown, fn: (o: Obj) => void) => {
    if (Array.isArray(v)) for (const x of v) if (isObj(x)) fn(x);
  };
  note('DiagramDoc', doc);
  note('Notation', doc.notation);
  each(doc.nodes, n => {
    note('DiagramNode', n);
    each(n.labelRuns, run => note('TextRun', run));
    note('NodeStyle', n.style);
    if (isObj(n.style)) note('Padding', n.style.padding);
    note('MessageRange', n.messageRange);
    each(n.branches, b => note('FragmentBranch', b));
  });
  each(doc.edges, e => {
    note('DiagramEdge', e);
    note('EdgeStyle', e.style);
    for (const r of [e.labelRuns, e.fromLabelRuns, e.toLabelRuns])
      each(r, run => note('TextRun', run));
    each(e.waypoints, p => note('Point', p));
  });
  each(doc.groups, g => {
    note('DiagramGroup', g);
    note('GroupStyle', g.style);
    each(g.labelRuns, run => note('TextRun', run));
    note('GroupLayout', g.layout);
  });
  each(doc.icons, icon => {
    note('DocIcon', icon);
    each(icon.paths, p => note('IconPath', p));
  });
}

describe('valid fixtures', () => {
  it.each(docs)('%s validates', (_, doc) => {
    const result = validateDoc(doc);
    expect(result.ok ? [] : result.issues).toEqual([]);
    // The document comes back as given, not copied.
    expect(result.ok && result.doc).toBe(doc);
  });

  it('cover every diagram kind', () => {
    const kinds = new Set(docs.map(([, d]) => d.kind));
    for (const kind of DIAGRAM_KINDS) expect(kinds).toContain(kind);
  });

  it('together use every field of the schema', () => {
    const used = new Set<string>();
    for (const [, doc] of docs) usedFields(doc, used);
    const missing: string[] = [];
    for (const [type, keys] of OBJECT_TYPES)
      for (const key of keys)
        if (!used.has(`${type}.${key}`)) missing.push(`${type}.${key}`);
    expect(missing).toEqual([]);
  });
});
