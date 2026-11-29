import { describe, expect, it } from 'vitest';

import { coerceDoc } from '../coerce';
import type { DiagramDoc } from '../model/types';
import { validateDoc } from '../schema';
import { readText } from '../schema/test-files';
import type { MermaidImported } from './from-mermaid';
import { fromMermaid } from './from-mermaid';
import { loadMermaid } from './load';
import type { ManifestEntry } from './test-helpers';
import {
  CORPUS,
  expectValidDoc,
  manifest,
  mermaidFiles,
  noteOrderProblem,
  stressFiles,
} from './test-helpers';

const ENTRIES = new Map(manifest().map(e => [e.path, e]));

function entry(path: string): ManifestEntry {
  const e = ENTRIES.get(path);
  if (!e) throw new Error(`${path} is not in the manifest`);
  return e;
}

function expectCounts(path: string, text: string): MermaidImported {
  const r = fromMermaid(text);
  const doc = expectValidDoc(r);
  const e = entry(path);
  expect({
    nodes: doc.nodes.length,
    edges: doc.edges.length,
    groups: doc.groups?.length ?? 0,
  }).toEqual({ nodes: e.nodes, edges: e.edges, groups: e.groups ?? 0 });
  for (const [id, label] of Object.entries(e.detail?.labels ?? {}))
    expect(doc.nodes.find(n => n.id === id)?.label, id).toBe(label);
  return r as MermaidImported;
}

describe('the corpus flowcharts', () => {
  const files = [...mermaidFiles('flowchart'), ...mermaidFiles('architecture')];

  it('has files to check', () => {
    expect(files.length).toBeGreaterThanOrEqual(19);
  });

  it.each(files)('%s converts with the manifest counts', (path, text) => {
    expectCounts(path, text);
  });

  it.each(stressFiles().filter(([path]) => entry(path).kind === 'flowchart'))(
    '%s converts with the manifest counts',
    (path, text) => {
      expectCounts(path, text);
    }
  );

  it('reads every flowchart with no warning about its syntax', () => {
    // Warnings in the clean files are only about what the document cannot
    // hold, never about a statement that could not be read.
    for (const [path, text] of mermaidFiles('flowchart')) {
      const codes = fromMermaid(text).warnings.map(w => w.code);
      for (const code of [
        'invalid-line',
        'foreign-syntax',
        'unterminated-string',
      ])
        expect(codes, path).not.toContain(code);
    }
  });
});

describe('the messy corpus', () => {
  const read = (name: string): [string, string] => {
    const file = mermaidFiles('messy').find(([p]) =>
      p.endsWith(`/${name}.mmd`)
    );
    if (!file) throw new Error(name);
    return file;
  };
  const codes = (r: { warnings: { code: string }[] }): string[] =>
    r.warnings.map(w => w.code);

  it('reads a fenced chat reply and skips the prose around it', () => {
    const [path, text] = read('model-reply-fenced');
    const r = expectCounts(path, text);
    expect(codes(r)).toEqual(['text-outside-diagram', 'text-outside-diagram']);
    expect(r.warnings.every(w => w.severity === 'info')).toBe(true);
  });

  it('turns stray prose lines into warnings, not nodes', () => {
    const [path, text] = read('stray-prose-lines');
    const r = expectCounts(path, text);
    expect(codes(r)).toEqual(['invalid-line', 'invalid-line', 'invalid-line']);
    expect(r.warnings.map(w => w.line)).toEqual([2, 6, 11]);
    for (const n of r.doc.nodes)
      expect(n.label).not.toMatch(/process|helps|instead/);
  });

  it('reads keywords in any case, with a note for each', () => {
    const [path, text] = read('mixed-case-keywords');
    const r = expectCounts(path, text);
    expect(codes(r).every(c => c === 'non-standard-case')).toBe(true);
    expect(r.doc.nodes.find(n => n.id === 'ui')?.style).toEqual({
      fill: '#42b883',
    });
  });

  it('keeps the nodes of a reply cut off mid-label', () => {
    const [path, text] = read('truncated-stream');
    const r = expectCounts(path, text);
    expect(codes(r)).toEqual(['unclosed-bracket']);
    expect(r.doc.nodes.at(-1)).toEqual({ id: 'ranker', label: 'Ranking mod' });
  });

  it('closes subgraphs that are never closed', () => {
    const [path, text] = read('unclosed-subgraph');
    const r = expectCounts(path, text);
    expect(codes(r)).toEqual(['unclosed-block', 'unclosed-block']);
    expect(r.doc.groups).toEqual([
      { id: 'office', label: 'Riyadh office LAN' },
      { id: 'servers', label: 'Server room', group: 'office' },
    ]);
  });

  it('reads front matter, comments, semicolons and links without spaces', () => {
    const [path, text] = read('semicolons-and-comments');
    const r = expectCounts(path, text);
    expect(codes(r)).toEqual(['ignored-config']);
    expect(r.warnings[0]?.message).toContain('Webhook delivery');
  });

  it('reports ER lines under a flowchart header and creates nothing', () => {
    const [path, text] = read('er-lines-under-flowchart');
    const r = expectCounts(path, text);
    expect(codes(r)).toEqual([
      'foreign-syntax',
      'foreign-syntax',
      'foreign-syntax',
    ]);
    expect(r.warnings[0]?.message).toContain('ER');
  });

  it('reads a sequence with explanation lines, skipping the explanations', () => {
    const [path, text] = read('sequence-with-explanations');
    const r = expectSequence(path, text);
    expect(r.warnings.map(w => [w.code, w.line])).toEqual([
      ['invalid-line', 7],
      ['invalid-line', 11],
    ]);
  });

  it('closes a class body never closed before the next class', () => {
    const [path, text] = read('class-unclosed-brace');
    const r = expectGraph(path, text);
    expect(codes(r)).toEqual(['unclosed-block']);
    expect(r.warnings[0]?.line).toBe(2);
  });
});

/** Converts a sequence file and checks it against its manifest entry:
 *  participants, messages and boxes, then fragments, notes and activation
 *  bars where the entry gives them. */
function expectSequence(path: string, text: string): MermaidImported {
  const r = fromMermaid(text);
  const doc = expectValidDoc(r);
  expect((r as MermaidImported).type).toBe('sequence');
  expect(doc.kind).toBe('sequence');
  const e = entry(path);
  const shaped = (shape: string) => doc.nodes.filter(n => n.shape === shape);
  expect({
    nodes: shaped('lifeline').length,
    edges: doc.edges.filter(x => x.variant === 'message').length,
    groups: doc.groups?.length ?? 0,
  }).toEqual({ nodes: e.nodes, edges: e.edges, groups: e.groups ?? 0 });
  expect(doc.edges).toHaveLength(e.edges);
  expect(noteOrderProblem(doc)).toBeNull();
  const d = e.detail ?? {};
  if (d.fragments !== undefined)
    expect(shaped('fragment')).toHaveLength(d.fragments);
  if (d.notes !== undefined) expect(shaped('note')).toHaveLength(d.notes);
  if (d.activations !== undefined)
    expect(
      doc.nodes
        .filter(n => n.lifeline !== undefined && n.shape === 'rect')
        .map(n => ({
          on: n.lifeline,
          from: n.messageRange?.from,
          to: n.messageRange?.to,
        }))
    ).toEqual(d.activations);
  return r as MermaidImported;
}

describe('the corpus sequence diagrams', () => {
  const files = mermaidFiles('sequence');

  it('has files to check', () => {
    expect(files.length).toBeGreaterThanOrEqual(7);
  });

  it.each(files)(
    '%s converts with the manifest counts and detail',
    (path, text) => {
      expectSequence(path, text);
    }
  );

  it.each(files)('%s has no warning about its syntax', (path, text) => {
    const codes = fromMermaid(text).warnings.map(w => w.code);
    for (const code of [
      'invalid-line',
      'foreign-syntax',
      'misplaced-section',
      'unclosed-block',
      'unexpected-end',
      'approximate-position',
      'empty-block',
      'unmatched-activation',
    ])
      expect(codes, path).not.toContain(code);
  });
});

/**
 * Converts a class, ER or state file and checks it against its manifest
 * entry: every node, edge and group (notes and the dashed edges that tie
 * them to what they are about included, as the README's counting rules
 * say), then each class's rows where the entry lists them.
 */
function expectGraph(path: string, text: string): MermaidImported {
  const r = expectCounts(path, text);
  const e = entry(path);
  expect(r.type).toBe(e.kind);
  expect(r.doc.kind).toBe(e.kind);
  for (const [label, rows] of Object.entries(e.detail?.members ?? {})) {
    const node = r.doc.nodes.find(n => n.label?.replace(/<.*>$/, '') === label);
    expect(node, label).toBeDefined();
    expect((node?.compartments ?? []).flat().length, label).toBe(rows);
  }
  return r;
}

describe('the corpus class, ER and state diagrams', () => {
  const files = [
    ...mermaidFiles('class'),
    ...mermaidFiles('er'),
    ...mermaidFiles('state'),
  ];

  it('has files to check', () => {
    expect(files.length).toBeGreaterThanOrEqual(10);
  });

  it.each(files)(
    '%s converts with the manifest counts and detail',
    (path, text) => {
      expectGraph(path, text);
    }
  );

  it.each(stressFiles().filter(([path]) => entry(path).kind === 'er'))(
    '%s converts with the manifest counts',
    (path, text) => {
      expectGraph(path, text);
    }
  );

  it.each(files)('%s has no warning about its syntax', (path, text) => {
    const codes = fromMermaid(text).warnings.map(w => w.code);
    for (const code of [
      'invalid-line',
      'foreign-syntax',
      'unclosed-block',
      'unexpected-end',
      'unterminated-string',
      'unknown-target',
    ])
      expect(codes, path).not.toContain(code);
  });

  it('keeps a namespace as a group', () => {
    const [path, text] = mermaidFiles('class').find(([p]) =>
      p.endsWith('generics-lollipop-self.mmd')
    ) as [string, string];
    expect(expectGraph(path, text).doc.groups).toEqual([
      { id: 'Persistence', label: 'Persistence' },
    ]);
  });
});

describe('the corpus requirement diagrams', () => {
  const files = mermaidFiles('requirement');

  it('has files to check', () => {
    expect(files.length).toBeGreaterThanOrEqual(3);
  });

  it.each(files)(
    '%s converts with the manifest counts and detail',
    (path, text) => {
      const r = expectCounts(path, text);
      expect(r.type).toBe('requirement');
      expect(r.doc.kind).toBe('free');
      expect(r.doc.nodes.every(n => n.stereotype)).toBe(true);
      for (const [label, rows] of Object.entries(
        entry(path).detail?.members ?? {}
      ))
        expect(
          r.doc.nodes.find(n => n.label === label)?.compartments?.flat().length,
          label
        ).toBe(rows);
    }
  );

  it.each(files)('%s has no warning about its syntax', (path, text) => {
    const codes = fromMermaid(text).warnings.map(w => w.code);
    for (const code of [
      'invalid-line',
      'foreign-syntax',
      'unclosed-block',
      'unexpected-end',
    ])
      expect(codes, path).not.toContain(code);
  });
});

describe('the corpus user journeys', () => {
  const files = mermaidFiles('journey');

  it('has files to check', () => {
    expect(files.length).toBeGreaterThanOrEqual(4);
  });

  it.each(files)(
    '%s converts with the manifest counts and labels',
    (path, text) => {
      const r = expectCounts(path, text);
      expect(r.type).toBe('journey');
      expect(r.doc.kind).toBe('free');
      expect(r.doc.layout).toBe('tree');
      for (const [id, label] of Object.entries(
        entry(path).detail?.labels ?? {}
      ))
        expect(r.doc.nodes.find(n => n.id === id)?.label, id).toBe(label);
    }
  );

  it.each(files.filter(([p]) => !p.endsWith('messy-reply-with-prose.mmd')))(
    '%s has no warning about its syntax or its scores',
    (path, text) => {
      const codes = fromMermaid(text).warnings.map(w => w.code);
      for (const code of ['invalid-line', 'foreign-syntax', 'invalid-value'])
        expect(codes, path).not.toContain(code);
    }
  );

  it('colours a card by its score and leaves a card with a bad score plain', () => {
    const [path, text] = files.find(([p]) =>
      p.endsWith('messy-reply-with-prose.mmd')
    ) as [string, string];
    const r = expectCounts(path, text);
    const tasks = r.doc.nodes.filter(n => n.id.startsWith('task:'));
    expect(
      tasks.filter(n => n.style?.color).map(n => n.label?.split('\n')[1])
    ).toEqual(['4/5', '1/5', '5/5']);
  });
});

describe('the corpus mind maps', () => {
  const files = mermaidFiles('mindmap');

  it('has files to check', () => {
    expect(files.length).toBeGreaterThanOrEqual(3);
  });

  it.each(files)('%s converts with the manifest counts', (path, text) => {
    const r = expectCounts(path, text);
    expect(r.type).toBe('mindmap');
    expect(r.doc.kind).toBe('mindmap');
    // One root, and every other node has exactly one edge into it.
    const into = new Set(r.doc.edges.map(e => e.to));
    expect(into.size).toBe(r.doc.edges.length);
    expect(r.doc.nodes.filter(n => !into.has(n.id))).toHaveLength(1);
    expect(r.doc.edges.every(e => e.toHead === 'none')).toBe(true);
  });

  it.each(files)('%s has no warning about its syntax', (_, text) => {
    const codes = fromMermaid(text).warnings.map(w => w.code);
    for (const code of [
      'invalid-line',
      'unclosed-bracket',
      'unterminated-string',
      'second-root',
      'mixed-indentation',
    ])
      expect(codes).not.toContain(code);
  });

  it('draws the icon line with the built-in warning icon', () => {
    const [path, text] = files.find(([p]) =>
      p.endsWith('product-launch.mmd')
    ) as [string, string];
    const doc = expectCounts(path, text).doc;
    expect(doc.nodes.find(n => n.label === 'Risks')?.icon).toBe('warning');
  });
});

describe('the corpus C4 diagrams', () => {
  const files = mermaidFiles('c4');

  it('has files to check', () => {
    expect(files.length).toBeGreaterThanOrEqual(4);
  });

  it.each(files)('%s converts with the manifest counts', (path, text) => {
    const r = expectCounts(path, text);
    expect(r.type).toBe('c4');
    expect(r.doc.kind).toBeUndefined();
    // Every element carries its type, and every frame its title.
    expect(r.doc.nodes.every(n => n.stereotype)).toBe(true);
    expect((r.doc.groups ?? []).every(g => g.label)).toBe(true);
  });

  it.each(files.filter(([p]) => !p.endsWith('login-dynamic.mmd')))(
    '%s has no warning about its syntax',
    (_, text) => {
      const codes = fromMermaid(text).warnings.map(w => w.code);
      for (const code of [
        'invalid-line',
        'foreign-syntax',
        'unclosed-block',
        'unexpected-end',
        'unterminated-string',
        'unclosed-bracket',
        'unknown-target',
        'invalid-value',
      ])
        expect(codes).not.toContain(code);
    }
  );

  it('reads the messy chat reply and says what it skipped', () => {
    const [path, text] = files.find(([p]) =>
      p.endsWith('login-dynamic.mmd')
    ) as [string, string];
    const r = expectCounts(path, text);
    expect(
      r.warnings.filter(w => w.severity === 'warning').map(w => w.code)
    ).toEqual([
      'invalid-line',
      'unterminated-string',
      'unclosed-bracket',
      'unknown-target',
    ]);
    expect(r.doc.edges.map(e => e.label?.split(':')[0])).toEqual([
      '1',
      '2',
      '3',
      '4',
      '5',
      '6',
      '7',
      '8',
      '9',
    ]);
  });
});

describe('the corpus kanban boards', () => {
  const files = mermaidFiles('kanban');

  it('has files to check', () => {
    expect(files.length).toBeGreaterThanOrEqual(4);
  });

  it.each(files)(
    '%s converts with the manifest counts and detail',
    (path, text) => {
      const r = expectCounts(path, text);
      expect(r.type).toBe('kanban');
      expect(r.doc.kind).toBe('free');
      expect(r.doc.layout).toBeUndefined();
      // No line, and every column is a titled frame that stacks its cards.
      expect(r.doc.edges).toEqual([]);
      const [board, ...columns] = r.doc.groups ?? [];
      expect(board?.layout).toEqual({ name: 'stack', axis: 'across', gap: 32 });
      expect(
        columns.every(
          g => g.label && g.layout?.name === 'stack' && !g.layout.axis
        )
      ).toBe(true);
    }
  );

  it.each(files.filter(([p]) => p.includes('sprint') || p.includes('support')))(
    '%s has no warning at all',
    (_, text) => {
      expect(fromMermaid(text).warnings).toEqual([]);
    }
  );

  it('says what the messy reply skipped', () => {
    const [, text] = files.find(([p]) => p.includes('messy')) as [
      string,
      string,
    ];
    expect(
      fromMermaid(text)
        .warnings.filter(w => w.severity === 'warning')
        .map(w => w.code)
    ).toEqual(['unclosed-block', 'unclosed-bracket', 'invalid-line']);
  });
});

/**
 * Every entry of the manifest, held to its `expect`: a Mermaid file that
 * `fromMermaid` imports with the entry's counts, one whose type it does not
 * read yet, or a JSON document that is valid as it stands. The counting
 * rules are the README's: for a sequence diagram, lifelines, messages and
 * boxes; for every other kind, all the nodes, edges and groups. Reading
 * with `loadMermaid`, which loads one type's reader at a time, is held to
 * the same.
 */
describe.each([
  ['fromMermaid', (text: string) => Promise.resolve(fromMermaid(text))],
  ['loadMermaid', (text: string) => loadMermaid(text)],
] as const)('every manifest entry, read by %s', (_, read) => {
  const counts = (doc: DiagramDoc, kind: string) =>
    kind === 'sequence'
      ? {
          nodes: doc.nodes.filter(n => n.shape === 'lifeline').length,
          edges: doc.edges.filter(x => x.variant === 'message').length,
          groups: doc.groups?.length ?? 0,
        }
      : {
          nodes: doc.nodes.length,
          edges: doc.edges.length,
          groups: doc.groups?.length ?? 0,
        };

  // PlantUML files are held to their entries by the PlantUML reader's
  // own corpus test.
  it.each(
    manifest()
      .filter(e => e.format !== 'plantuml')
      .map(e => [e.path, e] as const)
  )('%s is what its entry says', async (path, e) => {
    const text = readText(`${CORPUS}/${path}`);
    let doc: DiagramDoc;
    if (e.format === 'json') {
      expect(e.expect).toBe('valid');
      doc = JSON.parse(text) as DiagramDoc;
      expect(validateDoc(doc).ok).toBe(true);
      expect(coerceDoc(doc).notes).toEqual([]);
    } else {
      const r = await read(text);
      expect(['import', 'unsupported']).toContain(e.expect);
      if (e.expect === 'unsupported') {
        expect(r).toMatchObject({ status: 'unsupported', type: e.kind });
        return;
      }
      doc = expectValidDoc(r);
      expect((r as MermaidImported).type).toBe(e.kind);
    }
    expect(counts(doc, e.kind)).toEqual({
      nodes: e.nodes,
      edges: e.edges,
      groups: e.groups ?? 0,
    });
  });
});
