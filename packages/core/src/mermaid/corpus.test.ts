import { describe, expect, it } from 'vitest';

import type { MermaidImported } from './from-mermaid';
import { fromMermaid } from './from-mermaid';
import type { ManifestEntry } from './test-helpers';
import {
  expectValidDoc,
  manifest,
  mermaidFiles,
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
      { id: 'servers', label: 'Server room', parent: 'office' },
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

  it.each([
    ['sequence-with-explanations', 'sequence', 'sequenceDiagram'],
    ['class-unclosed-brace', 'class', 'classDiagram'],
  ])('reports %s as an unsupported %s diagram', (name, type, keyword) => {
    const r = fromMermaid(read(name)[1]);
    expect(r).toMatchObject({ status: 'unsupported', type, keyword });
  });
});

describe('the other diagram types', () => {
  const TYPES: Record<string, string> = {
    sequence: 'sequence',
    class: 'class',
    er: 'er',
    state: 'state',
    mindmap: 'mindmap',
  };

  it.each(Object.entries(TYPES))('%s files are reported as %s', folder => {
    const files = mermaidFiles(folder);
    expect(files.length).toBeGreaterThan(0);
    for (const [path, text] of files) {
      const r = fromMermaid(text);
      expect(r.status, path).toBe('unsupported');
      if (r.status !== 'unsupported') continue;
      expect(r.type, path).toBe(TYPES[folder]);
      expect(r.source.startsWith(r.keyword), path).toBe(true);
      expect(
        r.warnings.map(w => w.code),
        path
      ).toEqual(['unsupported-diagram']);
    }
  });

  it('reports the generated ER file as unsupported', () => {
    for (const [path, text] of stressFiles()) {
      if (entry(path).kind !== 'er') continue;
      expect(fromMermaid(text)).toMatchObject({
        status: 'unsupported',
        type: 'er',
      });
    }
  });
});
