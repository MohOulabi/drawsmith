/* The editor's default templates and the template dialog's rule for what
   can be added beside what, imported from the registry's source as a
   host's copy runs them: every template is a valid document that draws
   with no warning in both languages, and only diagrams placed by position
   are offered side by side. */

import { readFileSync } from 'node:fs';
import type { DiagramDoc } from '@drawsmith/core';
import { readRows } from '@drawsmith/core/document';
import { fromMermaid } from '@drawsmith/core/mermaid';
import { toMermaid } from '@drawsmith/core/mermaid/write';
import { prepareRender, renderDiagram } from '@drawsmith/core/render';
import { validateDoc } from '@drawsmith/core/validate';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_TEMPLATES,
  DEFAULT_TEMPLATES_AR,
} from '@/components/editor/default-templates';
import { isEmptyDoc } from '@/components/editor/template-dialog';
// The scripts declare no icon package; the built-in set is read from its
// source, as the registry's editor draws with it.
import { builtinIconSet } from '../packages/icons/src/all';

const LISTS = [
  ['English', DEFAULT_TEMPLATES],
  ['Arabic', DEFAULT_TEMPLATES_AR],
] as const;

const byId = (id: string): DiagramDoc => {
  const found = DEFAULT_TEMPLATES.find(t => t.id === id);
  if (!found) throw new Error(`no template ${id}`);
  return found.doc;
};

describe('the default templates', () => {
  it('are the same thirteen in both languages, in one order', () => {
    const ids = DEFAULT_TEMPLATES.map(t => t.id);
    expect(ids).toEqual([
      'flowchart',
      'kanban',
      'mindmap',
      'sequence',
      'org',
      'swimlane',
      'erd',
      'class',
      'activity',
      'journey',
      'timeline',
      'network',
      'c4',
    ]);
    expect(DEFAULT_TEMPLATES_AR.map(t => t.id)).toEqual(ids);
  });

  it('give every template a name and a line in each language', () => {
    for (const [en, ar] of DEFAULT_TEMPLATES.map(
      (t, i) => [t, DEFAULT_TEMPLATES_AR[i]] as const
    )) {
      expect(en.name.length).toBeGreaterThan(0);
      expect(en.description).toMatch(/\.$/);
      expect(ar?.name).toMatch(/\p{Script=Arabic}/u);
      expect(ar?.description).toMatch(/\p{Script=Arabic}/u);
    }
  });

  it('write their Arabic words in Arabic', () => {
    for (const t of DEFAULT_TEMPLATES_AR)
      for (const n of t.doc.nodes)
        if (n.label)
          expect(n.label, `${t.id} ${n.id}`).toMatch(/\p{Script=Arabic}/u);
  });

  for (const [language, list] of LISTS)
    it(`are valid documents that draw with no warning, in ${language}`, async () => {
      for (const t of list) {
        const valid = validateDoc(t.doc);
        expect(valid.ok ? [] : valid.issues, t.id).toEqual([]);
        const drawn = await renderDiagram(t.doc, { icons: builtinIconSet });
        expect(drawn.status, t.id).toBe('ok');
        if (drawn.status === 'ok') expect(drawn.warnings, t.id).toEqual([]);
      }
    }, 60_000);

  it('are a handful of elements each', () => {
    for (const t of DEFAULT_TEMPLATES)
      expect(
        t.doc.nodes.length + (t.doc.groups?.length ?? 0),
        t.id
      ).toBeLessThanOrEqual(12);
  });
});

describe('the entity and class templates', () => {
  for (const [language, list] of LISTS) {
    const find = (id: string): DiagramDoc => {
      const found = list.find(t => t.id === id);
      if (!found) throw new Error(`no template ${id}`);
      return found.doc;
    };

    it(`draw every cell of their rows whole, in ${language}`, async () => {
      for (const id of ['erd', 'class']) {
        const doc = find(id);
        const drawn = await renderDiagram(doc);
        if (drawn.status !== 'ok') throw new Error(drawn.status);
        const texts = [
          ...drawn.svg.matchAll(/<text[^>]*>([^<]*)<\/text>/g),
        ].map(m => m[1]);
        for (const n of doc.nodes)
          for (const row of n.compartments?.flat() ?? [])
            for (const cell of id === 'erd' ? row.split('\t') : [row])
              if (cell.trim())
                expect(texts, `${id} ${n.id}`).toContain(cell.trim());
      }
    });

    it(`keep every entity row as key, name and type, in ${language}`, () => {
      for (const n of find('erd').nodes) {
        const read = readRows(n.compartments?.flat() ?? [], 'er');
        expect(read.form, n.id).toBe('table');
        for (const row of read.cells) {
          expect(row[1], `${n.id}: the name`).not.toBe('');
          expect(row[2], `${n.id}: the type`).not.toBe('');
        }
      }
    });

    it(`write an entity diagram with its rows and its one to many lines, in ${language}`, () => {
      const doc = find('erd');
      const written = toMermaid(doc);
      expect(written.text.split('\n')[0]).toBe('erDiagram');
      // Only the palette colours cannot be written.
      expect(written.warnings.map(w => w.code)).toEqual(['dropped']);
      expect(written.text).toContain('entity1 ||--o{ entity2');
      const back = fromMermaid(written.text);
      if (back.status !== 'ok') throw new Error(back.status);
      expect(back.doc.kind).toBe('er');
      for (const n of doc.nodes)
        expect(
          back.doc.nodes.find(b => b.id === n.id)?.compartments,
          n.id
        ).toEqual(n.compartments);
      expect(
        back.doc.edges.map(e => [e.from, e.to, e.fromHead, e.toHead])
      ).toEqual(doc.edges.map(e => [e.from, e.to, 'one', 'zeroOrMany']));
    });

    it(`write a class diagram with its members and inheritance, in ${language}`, () => {
      const doc = find('class');
      const written = toMermaid(doc);
      expect(written.text.split('\n')[0]).toBe('classDiagram');
      expect(written.warnings.map(w => w.code)).toEqual(['dropped']);
      const back = fromMermaid(written.text);
      if (back.status !== 'ok') throw new Error(back.status);
      for (const n of doc.nodes)
        expect(
          back.doc.nodes.find(b => b.id === n.id)?.compartments,
          n.id
        ).toEqual(n.compartments);
      expect(
        back.doc.edges.map(e => [e.from, e.to, e.fromHead, e.toHead])
      ).toEqual(doc.edges.map(e => [e.from, e.to, 'triangle', 'none']));
    });
  }
});

/* What each default template is written to Mermaid as, and the warnings
   that writing gives, by language where they differ: its own type where
   Mermaid has one, a flowchart with a warning saying so where it has
   none, and dropped fields only for what Mermaid cannot hold (palette
   colours, sizes, places, ports, a board's name and direction, a
   sequence's direction). */
const WRITTEN: Record<string, { type: string; en: string[]; ar?: string[] }> = {
  flowchart: { type: 'flowchart', en: ['dropped'] },
  kanban: {
    type: 'kanban',
    en: ['dropped', 'dropped'],
    ar: ['dropped', 'dropped', 'dropped'],
  },
  mindmap: { type: 'mindmap', en: [] },
  sequence: { type: 'sequence', en: [], ar: ['dropped'] },
  org: { type: 'flowchart', en: ['written-as', 'dropped'] },
  swimlane: {
    type: 'flowchart',
    en: ['dropped', 'dropped', 'dropped', 'dropped'],
  },
  erd: { type: 'er', en: ['dropped'] },
  class: { type: 'class', en: ['dropped'] },
  activity: { type: 'state', en: ['dropped', 'dropped'] },
  journey: { type: 'journey', en: [], ar: ['dropped'] },
  timeline: { type: 'timeline', en: [], ar: ['dropped'] },
  network: {
    type: 'flowchart',
    en: ['written-as', 'dropped', 'dropped', 'dropped', 'dropped'],
  },
  c4: { type: 'c4', en: ['dropped'] },
};

describe('every default template written to Mermaid', () => {
  for (const [language, list] of LISTS)
    for (const t of list)
      it(`writes the ${t.id} template as its own type and reads it back, in ${language}`, () => {
        const want = WRITTEN[t.id];
        if (!want) throw new Error(`nothing expected of ${t.id}`);
        const written = toMermaid(t.doc);
        expect(written.type).toBe(want.type);
        expect(written.warnings.map(w => w.code)).toEqual(
          (language === 'Arabic' ? want.ar : undefined) ?? want.en
        );
        const back = fromMermaid(written.text);
        if (back.status !== 'ok') throw new Error(back.status);
        expect(back.doc.nodes.length).toBe(t.doc.nodes.length);
        expect(back.doc.edges.length).toBe(t.doc.edges.length);
        // Read back, it is written as the same type with nothing lost.
        const again = toMermaid(back.doc);
        expect(again.type).toBe(want.type);
        expect(again.text).toBe(written.text);
      });
});

describe('the timeline template', () => {
  const placed = async (doc: DiagramDoc) => {
    const drawn = await prepareRender(doc);
    if (drawn.status !== 'ok') throw new Error(drawn.status);
    const title = drawn.geometry.nodes.find(n => n.id === 'title');
    if (!title) throw new Error('no title');
    const periods = [0, 1, 2].map(n => {
      const box = drawn.geometry.groups.find(g => g.id === `period:${n}`);
      if (!box) throw new Error(`no period ${n}`);
      return box;
    });
    return { title, periods };
  };
  const timeline = (list: typeof DEFAULT_TEMPLATES): DiagramDoc => {
    const found = list.find(t => t.id === 'timeline');
    if (!found) throw new Error('no timeline');
    return found.doc;
  };

  it('reads from the left in English, its title over its start', async () => {
    const { title, periods } = await placed(timeline(DEFAULT_TEMPLATES));
    const x = periods.map(p => p.x);
    expect(x).toEqual([...x].sort((a, b) => a - b));
    expect(title.y + title.h).toBeLessThan(Math.min(...periods.map(p => p.y)));
    expect(title.x).toBeLessThanOrEqual(Math.min(...x));
  });

  it('reads from the right in Arabic, its title over its start', async () => {
    const { title, periods } = await placed(timeline(DEFAULT_TEMPLATES_AR));
    const x = periods.map(p => p.x);
    expect(x).toEqual([...x].sort((a, b) => b - a));
    expect(title.y + title.h).toBeLessThan(Math.min(...periods.map(p => p.y)));
    expect(title.x + title.w).toBeGreaterThanOrEqual(
      Math.max(...periods.map(p => p.x + p.w))
    );
  });
});

describe('an empty document', () => {
  it('is known', () => {
    const empty: DiagramDoc = { version: 1, nodes: [], edges: [] };
    expect(isEmptyDoc(empty)).toBe(true);
    expect(isEmptyDoc(byId('flowchart'))).toBe(false);
    expect(isEmptyDoc(byId('kanban'))).toBe(false);
  });
});

describe('the templates page', () => {
  const page = readFileSync(
    new URL(
      '../site/content/docs/reference/editor-templates.mdx',
      import.meta.url
    ),
    'utf8'
  );
  const rows = page
    .split('\n')
    .filter(
      l =>
        l.startsWith('| ') &&
        !l.startsWith('| Template') &&
        !l.startsWith('| ---')
    );

  it('lists every default template in order', () => {
    expect(rows.map(r => r.split('|')[1]?.trim())).toEqual(
      DEFAULT_TEMPLATES.map(t => t.name)
    );
  });

  it('gives no count that a change to a template would make wrong', () => {
    const counted =
      /\b(two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|\d+)\b/i;
    // "One to many" names a kind of relation, and a journey's score is
    // out of five in Mermaid itself.
    const description = page
      .split('\n')
      .find(l => l.startsWith('description:'));
    const said = [description ?? '', ...rows].map(l =>
      l.replace(/one to many|out of five/g, '')
    );
    for (const line of said) expect(line).not.toMatch(counted);
  });
});
