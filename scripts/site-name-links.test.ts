/* Which reference entry a code name on a page links to. A member named
   alone (`source`, `src`) links only to an owner the page has in view: one
   it names in its code, one the page itself documents, or the document's
   own types, which every page speaks of. A dotted name links only where its
   first part is the owner. A member that one type happens to have is not
   enough: `source`, `theme.css` and `src` went to `RenderUnsupported`,
   `ThemeScope` and `FontFaceSource` on pages that meant none of them. The
   data is read as the site reads it, from the site's folder (made by
   `bun scripts/reference-data.ts` there). */

import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';

type Names = typeof import('../site/lib/reference/names');
let names: Names;

const SITE = join(import.meta.dirname, '../site');
/** A rebuilt guide page that names `Diagram`. */
const GUIDE = '/docs/learn/show-a-diagram';

beforeAll(async () => {
  process.chdir(SITE);
  names = await import('../site/lib/reference/names');
});

const near = (...list: string[]) =>
  new Map(list.map(name => [name, 1] as [string, number]));

describe('a member named alone', () => {
  it('does not link to a type the page never names', () => {
    expect(names.linkFor('source', GUIDE, near())).toBeUndefined();
    expect(names.linkFor('src', GUIDE, near('App'))).toBeUndefined();
  });

  it('links to the owner the page names', () => {
    expect(names.linkFor('source', GUIDE, near('Diagram'))).toBe(
      '/docs/reference/react/diagram#Diagram.source'
    );
    expect(names.linkFor('src', GUIDE, near('FontFaceSource'))).toBe(
      '/docs/reference/export/browser#FontFaceSource.src'
    );
  });

  it("links a field of the document's own types on any rebuilt page", () => {
    expect(names.linkFor('fromPort', GUIDE, near())).toBe(
      '/docs/reference/core/types#DiagramEdge.fromPort'
    );
    expect(names.linkFor('label', GUIDE, near())).toMatch(
      /#DiagramNode\.label$/
    );
  });

  it('prefers a component to its props type', () => {
    expect(names.linkFor('streaming', GUIDE, near('Diagram'))).toBe(
      '/docs/reference/react/diagram#Diagram.streaming'
    );
  });
});

describe('a dotted name', () => {
  it('does not link by its last part to a type its first part is not', () => {
    expect(names.linkFor('theme.css', GUIDE, near())).toBeUndefined();
    expect(
      names.linkFor('theme.css', GUIDE, near('ThemeScope'))
    ).toBeUndefined();
  });

  it('links where its first part is the owner', () => {
    expect(names.linkFor('doc.nodes', GUIDE, near())).toBe(
      '/docs/reference/core/types#DiagramDoc.nodes'
    );
    expect(names.linkFor('state.mark', GUIDE, near())).toMatch(
      /#ContentState\.mark$/
    );
  });
});

describe('of several owners a page names', () => {
  it('the one it names most is meant', () => {
    const page = new Map([
      ['Canvas', 4],
      ['Diagram', 1],
    ]);
    expect(names.linkFor('colors', GUIDE, page)).toBe(
      '/docs/reference/react-edit/canvas#Canvas.colors'
    );
    const server = new Map([
      ['Diagram', 1],
      ['renderDiagram', 3],
    ]);
    expect(names.linkFor('colors', GUIDE, server)).toBe(
      '/docs/reference/core/drawing#RenderDiagramOptions.colors'
    );
  });
});

describe('an entry somewhere', () => {
  it('a member has one though the page names none of its owners', () => {
    expect(names.linkFor('source', GUIDE, near())).toBeUndefined();
    expect(names.hasEntry('source')).toBe(true);
    expect(names.hasEntry('ctx.toCanvas')).toBe(true);
    expect(names.hasEntry('Diagram')).toBe(true);
    expect(names.hasEntry('noSuchNameAnywhere')).toBe(false);
  });
});

describe('names with an entry of their own', () => {
  it('link as they did', () => {
    expect(names.linkFor('Diagram', GUIDE)).toBe(
      '/docs/reference/react/diagram#Diagram'
    );
    expect(names.linkFor('<Diagram source>', GUIDE)).toBe(
      '/docs/reference/react/diagram#Diagram'
    );
    expect(names.linkFor('DiagramDoc.nodes', GUIDE)).toBe(
      '/docs/reference/core/types#DiagramDoc.nodes'
    );
    expect(names.linkFor('renderDiagram()', GUIDE)).toMatch(/#renderDiagram$/);
  });
});

describe('the names a page has in view', () => {
  it('are the names with a capital in its source, never a plain word', () => {
    const seen = names.namesInCode(
      "The sequence kind.\nimport { Diagram } from '@drawsmith/react';\n<Signature names={['FontFaceSource', 'mindMap']} />"
    );
    expect([...seen.keys()].sort()).toEqual([
      'Diagram',
      'FontFaceSource',
      'Signature',
      'The',
      'mindMap',
    ]);
  });
});
