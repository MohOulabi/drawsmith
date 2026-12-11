import { describe, expect, it } from 'vitest';

import { coerceDoc } from '../../coerce';
import type { DiagramDoc, DiagramNode } from '../../model/types';
import { listFiles, readText } from '../../schema/test-files';
import type { ShapeDefinition } from '../../shapes/types';
import { fromMermaid } from '../from-mermaid';
import {
  CORPUS,
  expectValidDoc,
  mermaidFiles,
  stressFiles,
} from '../test-helpers';
import { toMermaid } from './to-mermaid';

/**
 * The differences between two documents, element by element: an element
 * missing or added, the order of elements, and each field that differs.
 */
function differences(a: DiagramDoc, b: DiagramDoc): string[] {
  const out: string[] = [];
  const field = (path: string, x: unknown, y: unknown): void => {
    if (JSON.stringify(x) !== JSON.stringify(y))
      out.push(`${path}: ${JSON.stringify(x)} -> ${JSON.stringify(y)}`);
  };
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)]))
    if (k !== 'nodes' && k !== 'edges' && k !== 'groups')
      field(k, a[k as keyof DiagramDoc], b[k as keyof DiagramDoc]);
  for (const [list, word] of [
    ['nodes', 'node'],
    ['edges', 'edge'],
    ['groups', 'group'],
  ] as const) {
    const xs = (a[list] ?? []) as { id: string }[];
    const ys = (b[list] ?? []) as { id: string }[];
    const yById = new Map(ys.map(y => [y.id, y]));
    const xIds = new Set(xs.map(x => x.id));
    for (const x of xs) {
      const y = yById.get(x.id);
      if (!y) {
        out.push(`${word} ${x.id}: missing`);
        continue;
      }
      for (const k of new Set([...Object.keys(x), ...Object.keys(y)]))
        field(
          `${word} ${x.id}.${k}`,
          (x as Record<string, unknown>)[k],
          (y as Record<string, unknown>)[k]
        );
    }
    for (const y of ys) if (!xIds.has(y.id)) out.push(`${word} ${y.id}: added`);
    const order = (zs: { id: string }[], keep: Set<string>) =>
      zs.map(z => z.id).filter(id => keep.has(id));
    const both = new Set(xs.map(x => x.id).filter(id => yById.has(id)));
    field(`${list} order`, order(xs, both), order(ys, both));
  }
  return out;
}

/**
 * The differences a round trip may show, and only these: each is something
 * the document says that Mermaid cannot, and `toMermaid` warns about the
 * element named first.
 */
const ALLOWED: Record<string, [string, string[]]> = {
  'mermaid/state/media-player-concurrent.mmd': [
    'start:Active:1',
    [
      // The document has no concurrent regions (the import warned that it
      // draws them in one frame), so the second region's start is written
      // as the composite's one [*] and read back as its first start.
      'node start:Active:1: missing',
      'edge link:9.from: "start:Active:1" -> "start:Active"',
    ],
  ],
  'mermaid/requirement/model-reply.mmd': [
    'link:4',
    [
      // The reply uses a verb Mermaid does not have, which the import
      // keeps as the line's label. A requirement diagram can only say one
      // of its own verbs.
      'edge link:4.label: "«mitigates»" -> "«traces»"',
    ],
  ],
};

/**
 * What a round trip may say although the document comes back the same:
 * the text holds something as the file had it, which Mermaid itself may
 * not draw.
 */
const SAID: Record<string, string[]> = {
  // Tasks whose score is a word, out of range or missing.
  'mermaid/journey/messy-reply-with-prose.mmd': ['approximate'],
};

/** A host's shape for a node written as a rectangle, and one for a
 *  rounded box: each stands in as the shape the node had. */
const STAND_INS: ShapeDefinition[] = (['rect', 'round'] as const).map(s => ({
  name: `custom:test/${s}`,
  size: { w: 80, h: 40 },
  outline: (w, h) => `M0 0H${w}V${h}H0Z`,
  standIn: s,
}));

/** `doc` with each plain node (a rectangle or a rounded box, with no
 *  icon) of a host's shape that stands in as what it was. */
function withHostShapes(doc: DiagramDoc): DiagramDoc {
  return {
    ...doc,
    nodes: doc.nodes.map((n): DiagramNode => {
      const s = n.shape ?? 'rect';
      return (s === 'rect' || s === 'round') && n.icon === undefined
        ? { ...n, shape: `custom:test/${s}` }
        : n;
    }),
  };
}

/** Minted ids as they would look in the text. */
const MINTED =
  /(^|[\s>|([{,])(link|note|note-link|message|fragment|activation|box|subgraph|node):\d+/m;

describe('a Mermaid corpus file, written out and read back', {
  timeout: 120_000,
}, () => {
  const files = [
    ...[
      'flowchart',
      'architecture',
      'messy',
      'sequence',
      'class',
      'er',
      'state',
      'mindmap',
      'timeline',
      'requirement',
      'c4',
      'journey',
      'kanban',
    ].flatMap(f => mermaidFiles(f)),
    ...stressFiles(),
  ].filter(([, text]) => fromMermaid(text).status === 'ok');

  it('has files to check', () => {
    expect(files.length).toBeGreaterThanOrEqual(69);
  });

  it.each(files)('%s gives the same document', (path, text) => {
    const first = expectValidDoc(fromMermaid(text));
    const written = toMermaid(first);
    // With no type named, the text is of the type the file was.
    expect(written.type).toBe(first.notation?.type);
    const again = fromMermaid(written.text);
    const second = expectValidDoc(again);
    const [id, allowed] = ALLOWED[path] ?? ['', []];
    expect(differences(first, second)).toEqual(allowed);
    if (allowed.length) expect(written.warnings.map(w => w.id)).toContain(id);
    else
      expect(
        written.warnings.filter(w => w.code !== 'dropped').map(w => w.code),
        path
      ).toEqual(SAID[path] ?? []);
    // Nothing the writer wrote is a syntax the reader cannot read.
    for (const code of [
      'invalid-line',
      'foreign-syntax',
      'unterminated-string',
      'unclosed-bracket',
      'unclosed-block',
      'unexpected-end',
    ])
      expect(again.warnings.map(w => w.code)).not.toContain(code);
    expect(MINTED.test(written.text)).toBe(false);
  });

  it.each(
    files.filter(([, text]) => {
      const t = (fromMermaid(text) as { doc: DiagramDoc }).doc;
      return (
        // The types with classes, which can carry a host shape's name.
        ![
          'sequence',
          'architecture',
          'timeline',
          'c4',
          'journey',
          'kanban',
        ].includes(toMermaid(t).type)
      );
    })
  )('%s keeps a host shape on its plain nodes', (path, text) => {
    const first = expectValidDoc(fromMermaid(text));
    const hosted = withHostShapes(first);
    const written = toMermaid(hosted, { shapes: STAND_INS });
    const read = fromMermaid(written.text);
    const again = expectValidDoc(read);
    const [, allowed] = ALLOWED[path] ?? ['', []];
    expect(differences(hosted, again)).toEqual(allowed);
    const hosts = hosted.nodes.filter(n => n.shape?.startsWith('custom:'));
    if (hosts.length)
      expect(written.warnings.filter(w => w.code === 'stand-in')).not.toEqual(
        []
      );
    expect(read.warnings.map(w => w.code)).not.toContain('unknown-class');
  });

  it.each(files)('%s writes the same text again', (_, text) => {
    const doc = (fromMermaid(text) as { doc: DiagramDoc }).doc;
    const once = toMermaid(doc).text;
    expect(toMermaid(doc).text).toBe(once);
    const again = fromMermaid(once) as { doc: DiagramDoc };
    expect(toMermaid(again.doc).text).toBe(once);
  });
});

describe('a JSON corpus document, written out', { timeout: 60_000 }, () => {
  const files = [
    ...listFiles(`${CORPUS}/json`, '.json'),
    ...listFiles(`${CORPUS}/stress`, '.json'),
  ].map(f => [f.slice(CORPUS.length + 1), f] as const);

  it('has files to check', () => {
    expect(files.length).toBeGreaterThanOrEqual(30);
  });

  it.each(files)('%s reads back as a valid document', (_, file) => {
    const doc = coerceDoc(JSON.parse(readText(file))).doc;
    const written = toMermaid(doc);
    expect(written.warnings.map(w => w.code)).not.toContain('internal-error');
    const again = fromMermaid(written.text);
    expectValidDoc(again);
    for (const code of [
      'invalid-line',
      'foreign-syntax',
      'unterminated-string',
      'unclosed-bracket',
      'unclosed-block',
      'unexpected-end',
    ])
      expect(again.warnings.map(w => w.code)).not.toContain(code);
    // Each kind of dropped field is reported once.
    const dropped = written.warnings
      .filter(w => w.code === 'dropped')
      .map(w => w.message.split(' cannot be written')[0]);
    expect(new Set(dropped).size).toBe(dropped.length);
    expect(MINTED.test(written.text)).toBe(false);
  });
});

describe('a backdrop, written out', () => {
  it('is written as an ordinary node, with one warning, and comes back as one', () => {
    const doc: DiagramDoc = {
      version: 1,
      kind: 'flowchart',
      notation: { name: 'mermaid', type: 'flowchart' },
      nodes: [
        { id: 'sheet', label: 'Sheet', backdrop: true },
        { id: 'a', label: 'A' },
        { id: 'b', label: 'B', backdrop: true },
      ],
      edges: [{ id: 'link:0', from: 'a', to: 'sheet' }],
    };
    const written = toMermaid(doc);
    const warnings = written.warnings.filter(w =>
      w.message.startsWith('A backdrop')
    );
    expect(warnings.map(w => [w.code, w.id])).toEqual([['dropped', 'sheet']]);
    const again = fromMermaid(written.text);
    expectValidDoc(again);
    if (again.status !== 'ok') throw new Error(again.status);
    expect(differences(doc, again.doc)).toEqual([
      'node sheet.backdrop: true -> undefined',
      'node b.backdrop: true -> undefined',
    ]);
  });
});

describe('a flipped node, written out', () => {
  it('warns once, naming the first node with a flip set, and comes back unflipped', () => {
    const doc: DiagramDoc = {
      version: 1,
      kind: 'flowchart',
      notation: { name: 'mermaid', type: 'flowchart' },
      nodes: [
        { id: 'a', label: 'A', flipX: true },
        { id: 'b', label: 'B', flipX: true, flipY: true },
        { id: 'c', label: 'C', flipY: false },
      ],
      edges: [],
    };
    const written = toMermaid(doc);
    expect(
      written.warnings
        .filter(w => w.message.startsWith('A flip'))
        .map(w => [w.code, w.id])
    ).toEqual([['dropped', 'a']]);
    const again = fromMermaid(written.text);
    if (again.status !== 'ok') throw new Error(again.status);
    expect(differences(doc, again.doc)).toEqual([
      'node a.flipX: true -> undefined',
      'node b.flipX: true -> undefined',
      'node b.flipY: true -> undefined',
      'node c.flipY: false -> undefined',
    ]);
  });
});

describe('a mind map with a folded branch, written out', () => {
  it('keeps the tree and its look, and warns once that the fold is lost', () => {
    const doc: DiagramDoc = {
      version: 1,
      kind: 'mindmap',
      notation: { name: 'mermaid', type: 'mindmap' },
      oneSided: true,
      nodes: [
        { id: 'node:0', label: 'Root' },
        { id: 'node:1', label: 'Plain', collapsed: true },
        { id: 'node:2', label: 'Under it' },
        { id: 'r', label: 'Rounded', shape: 'round' },
      ],
      edges: [
        { id: 'link:0', from: 'node:0', to: 'node:1', toHead: 'none' },
        { id: 'link:1', from: 'node:1', to: 'node:2', toHead: 'none' },
        { id: 'link:2', from: 'node:0', to: 'r', toHead: 'none' },
      ],
    };
    const written = toMermaid(doc);
    expect(written.text).toBe(
      [
        'mindmap',
        '  Root',
        '    Plain',
        '      Under it',
        '    r("Rounded")',
        '',
      ].join('\n')
    );
    expect(
      written.warnings
        .filter(w => w.code === 'dropped')
        .map(w => [w.message.split(' cannot')[0], w.id])
    ).toEqual([
      ['Branches on one side', undefined],
      ['A folded branch', 'node:1'],
    ]);
    const again = fromMermaid(written.text);
    if (again.status !== 'ok') throw new Error(again.status);
    expect(differences(doc, again.doc)).toEqual([
      'oneSided: true -> undefined',
      'node node:1.collapsed: true -> undefined',
    ]);
  });
});

describe('the rows of an entity, written out', () => {
  const entity = (rows: string[]): DiagramDoc => ({
    version: 1,
    kind: 'er',
    nodes: [{ id: 'T', label: 'T', compartments: [rows] }],
    edges: [],
  });
  const said = (w: { warnings: { code: string; id?: string }[] }) =>
    w.warnings.map(x => [x.code, x.id]);
  const rowsBack = (text: string): string[] => {
    const again = fromMermaid(text);
    expectValidDoc(again);
    if (again.status !== 'ok') throw new Error(again.status);
    return again.doc.nodes[0]?.compartments?.[0] ?? [];
  };

  it('writes every row it can, and says which it could not', () => {
    const written = toMermaid(entity(['PK  id     int', '    email', 'UK']));
    expect(written.text).toBe(
      'erDiagram\n  T {\n    int id PK\n    unknown email\n  }\n'
    );
    expect(said(written)).toEqual([
      ['skipped', 'T'],
      ['not-reimported', 'T'],
    ]);
    expect(written.warnings[0]?.message).toContain('row 3');
    expect(written.warnings[1]?.message).toContain('"email"');
    expect(rowsBack(written.text)).toEqual(['PK\tid\tint', '\temail\tunknown']);
    expect(toMermaid(entity(['UK'])).text).toBe('erDiagram\n  T\n');
  });

  it('reads rows written with two spaces and no padding each by its own runs', () => {
    const written = toMermaid(
      entity([
        'PK  id  bigint',
        'FK  product_id  bigint',
        '    created_at  timestamptz',
      ])
    );
    expect(written.text).toBe(
      [
        'erDiagram',
        '  T {',
        '    bigint id PK',
        '    bigint product_id FK',
        '    timestamptz created_at',
        '  }',
        '',
      ].join('\n')
    );
    expect(written.warnings).toEqual([]);
    expect(rowsBack(written.text)).toEqual([
      'PK\tid\tbigint',
      'FK\tproduct_id\tbigint',
      '\tcreated_at\ttimestamptz',
    ]);
  });

  it('keeps the columns when a key cell holds something that is not a key', () => {
    const written = toMermaid(entity(['PK  id    int', 'x   name  text']));
    expect(written.text).toBe(
      'erDiagram\n  T {\n    int id PK\n    text name\n  }\n'
    );
    expect(said(written)).toEqual([['dropped', 'T']]);
    expect(written.warnings[0]?.message).toContain('"x"');
    expect(rowsBack(written.text)).toEqual(['PK\tid\tint', '\tname\ttext']);
  });

  it('reads rows in tab form by place', () => {
    const rows = [
      'PK\tid\tbigint',
      '\temail\ttext\tthe  login',
      'FK, UK\towner_id\tbigint',
    ];
    const written = toMermaid(entity(rows));
    expect(written.text).toBe(
      [
        'erDiagram',
        '  T {',
        '    bigint id PK',
        '    text email "the  login"',
        '    bigint owner_id FK, UK',
        '  }',
        '',
      ].join('\n')
    );
    expect(written.warnings).toEqual([]);
    expect(rowsBack(written.text)).toEqual(rows);
  });

  it('keeps the columns of a tab row with an empty middle cell', () => {
    const written = toMermaid(entity(['PK\tid\tint', '\t\ttext\tno name']));
    expect(written.text).toBe('erDiagram\n  T {\n    int id PK\n  }\n');
    expect(said(written)).toEqual([['skipped', 'T']]);
    expect(written.warnings[0]?.message).toContain('row 2');
  });

  it('leaves out a word in the key column of a tab row', () => {
    const written = toMermaid(entity(['\tid\tint', 'x\tname\ttext']));
    expect(written.text).toBe(
      'erDiagram\n  T {\n    int id\n    text name\n  }\n'
    );
    expect(said(written)).toEqual([['dropped', 'T']]);
    expect(written.warnings[0]?.message).toContain('"x"');
  });
});
