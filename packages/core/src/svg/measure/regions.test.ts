import { describe, expect, it } from 'vitest';
import { coerceDoc } from '../../coerce';
import { fromMermaid } from '../../mermaid';
import { asRegion } from '../../model/as-region';
import { editingOf } from '../../model/editing';
import type { DiagramDoc } from '../../model/types';
import { registriesOf } from '../../parts';
import { here, listFiles, readText } from '../../schema/test-files';
import { createTableMeasurer } from '../../text';
import { DEFAULT_FACES } from '../../text/faces/default';
import { measure } from './measure';

/* A mind map or a sequence diagram made into a region on a free canvas is
   measured as the whole document was: what sizing reads of the document
   (a topic's part in the map, folded branches) it reads of the region. */

const CORPUS = here('../../../../corpus');
const OPTIONS = {
  shapes: registriesOf({}).shapes,
  measurer: createTableMeasurer(DEFAULT_FACES),
};

function read(file: string): DiagramDoc | undefined {
  const text = readText(file);
  if (file.endsWith('.json')) return coerceDoc(JSON.parse(text)).doc;
  const out = fromMermaid(text);
  return out.status === 'ok' ? out.doc : undefined;
}

const SEATED = [
  ...listFiles(`${CORPUS}/mermaid`, '.mmd'),
  ...listFiles(`${CORPUS}/json`, '.json'),
].flatMap(file => {
  const doc = read(file);
  return doc && !editingOf(doc, null).byPosition
    ? [[file.slice(CORPUS.length + 1), doc] as const]
    : [];
});

describe('a diagram made into a region', () => {
  it('reads both mind maps and sequence diagrams from the corpus', () => {
    const kinds = new Set(SEATED.map(([, d]) => editingOf(d, null).model));
    expect(kinds).toEqual(new Set(['mindmap', 'sequence']));
  });

  it.each(SEATED)('%s measures as the whole document', (_, doc) => {
    const region = asRegion(doc);
    expect(region).not.toBe(doc);
    expect(measure(region, OPTIONS).sizes).toEqual(measure(doc, OPTIONS).sizes);
  });

  it('folds a branch inside a region as the whole map does', () => {
    const map: DiagramDoc = {
      version: 1,
      kind: 'mindmap',
      nodes: [
        { id: 'root', label: 'Root' },
        { id: 'a', label: 'Branch', collapsed: true },
        { id: 'b', label: 'Hidden leaf' },
        { id: 'c', label: 'Leaf' },
      ],
      edges: [
        { id: 'e1', from: 'root', to: 'a' },
        { id: 'e2', from: 'a', to: 'b' },
        { id: 'e3', from: 'root', to: 'c' },
      ],
    };
    const whole = measure(map, OPTIONS);
    expect(whole.sizes.nodes.map(s => s.id)).toEqual(['root', 'a', 'c']);
    expect(measure(asRegion(map), OPTIONS).sizes).toEqual(whole.sizes);
    expect(measure(asRegion(map), OPTIONS).nodes).toEqual(whole.nodes);
  });

  it('reads a free node beside a mind map region as a plain node', () => {
    const map: DiagramDoc = {
      version: 1,
      kind: 'mindmap',
      nodes: [
        { id: 'root', label: 'Root' },
        { id: 'leaf', label: 'Leaf' },
      ],
      edges: [{ id: 'e', from: 'root', to: 'leaf' }],
    };
    const region = asRegion(map);
    const beside: DiagramDoc = {
      ...region,
      nodes: [...region.nodes, { id: 'free', label: 'Leaf' }],
      edges: [...region.edges, { id: 'x', from: 'leaf', to: 'free' }],
    };
    const sizes = measure(beside, OPTIONS).sizes.nodes;
    const plain = measure(
      { version: 1, nodes: [{ id: 'free', label: 'Leaf' }], edges: [] },
      OPTIONS
    ).sizes.nodes[0];
    expect(sizes.find(s => s.id === 'free')).toEqual(plain);
    expect(sizes.slice(0, 2)).toEqual(measure(map, OPTIONS).sizes.nodes);
  });
});
