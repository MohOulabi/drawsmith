import { describe, expect, it } from 'vitest';
import { coerceDoc } from '../../coerce/coerce';
import { asReader } from '../../coerce/test-reader';
import { fromMermaid } from '../../mermaid/from-mermaid';
import { toMermaid } from '../../mermaid/write/to-mermaid';
import type { DiagramDoc, DiagramNode } from '../../model/types';
import { DEFAULT_THEME } from '../../theme/theme';
import type { SceneElement } from '../scene/types';
import { drawDoc, MEASURER, SHAPES } from '../test-setup';
import { TEXT_PADDING } from './fit';
import { measure } from './measure';

/* A text element: a node of the `text` shape, words on the canvas with no
   box, sized by its words. */

function doc(...nodes: DiagramNode[]): DiagramDoc {
  return { version: 1, nodes, edges: [] };
}

function sized(node: DiagramNode) {
  const m = measure(doc(node), { shapes: SHAPES, measurer: MEASURER });
  const size = m.sizes.nodes[0] as { w: number; h: number };
  const text = m.nodes[0];
  if (!text) throw new Error('not measured');
  return { size, label: text.label };
}

const PAD = 2 * TEXT_PADDING;
const LINE = DEFAULT_THEME.node.fontSize * DEFAULT_THEME.node.lineHeight;

describe('a text element is sized by its words', () => {
  it('is as wide as one short line and as tall as it', () => {
    const { size, label } = sized({ id: 't', shape: 'text', label: 'Title' });
    expect(label.lines).toEqual(['Title']);
    expect(size.w).toBe(Math.ceil(label.w + PAD - 0.001));
    expect(size.h).toBe(Math.ceil(LINE + PAD - 0.001));
  });

  it('wraps a long text where labels wrap', () => {
    const words =
      'A caption that goes on for long enough to need a second line';
    const { size, label } = sized({ id: 't', shape: 'text', label: words });
    expect(label.lines.length).toBeGreaterThan(1);
    expect(label.w).toBeLessThanOrEqual(DEFAULT_THEME.node.maxLabelWidth);
    expect(size.h).toBe(Math.ceil(label.h + PAD - 0.001));
  });

  it('wraps at a width the author set and keeps a height it was given', () => {
    const words = 'A caption that wraps where its width says';
    const { size, label } = sized({
      id: 't',
      shape: 'text',
      label: words,
      w: 120,
      h: 300,
    });
    expect(size.w).toBe(120);
    expect(label.w).toBeLessThanOrEqual(120 - PAD);
    expect(label.lines.length).toBeGreaterThan(1);
    // A height the author set is kept while the words fit in it.
    expect(size.h).toBe(300);
    // One too small for the words gives way to them.
    const short = sized({ id: 't', shape: 'text', label: words, w: 120, h: 5 });
    expect(short.size.h).toBe(Math.ceil(short.label.h + PAD - 0.001));
  });

  it('is never narrower than its longest word', () => {
    const { size, label } = sized({
      id: 't',
      shape: 'text',
      label: 'Unbreakablewordhere',
      w: 20,
    });
    expect(size.w).toBeGreaterThanOrEqual(Math.ceil(label.w + PAD - 0.001));
  });

  it('keeps a small size with no words, so it can be found', () => {
    const { size } = sized({ id: 't', shape: 'text' });
    expect(size).toMatchObject({ w: 48, h: 27 });
  });
});

function texts(els: readonly SceneElement[]): SceneElement[] {
  return els.flatMap(el =>
    el.type === 'text'
      ? [el]
      : el.type === 'g'
        ? texts(el.children as SceneElement[])
        : []
  );
}

function paths(els: readonly SceneElement[]): SceneElement[] {
  return els.flatMap(el =>
    el.type === 'path'
      ? [el]
      : el.type === 'g'
        ? paths(el.children as SceneElement[])
        : []
  );
}

describe('a text element is drawn as words', () => {
  it('has no outline and no fill, and its words start at the left', () => {
    const { scene } = drawDoc(
      doc({ id: 't', shape: 'text', label: 'A note', x: 0, y: 0 })
    );
    const item = scene.items.find(i => i.id === 't');
    const els = item?.elements ?? [];
    expect(paths(els)).toEqual([]);
    const [line] = texts(els);
    expect(line).toMatchObject({
      text: 'A note',
      textAnchor: 'start',
      fill: 'var(--drawsmith-ink)',
      'data-drawsmith-piece': 'caption',
    });
  });

  it('starts right-to-left words at the right', () => {
    const { scene } = drawDoc(
      doc({ id: 't', shape: 'text', label: 'ملاحظة قصيرة', x: 0, y: 0 })
    );
    const els = scene.items.find(i => i.id === 't')?.elements ?? [];
    const [line] = texts(els);
    // `start` is the right end of right-to-left text.
    expect(line).toMatchObject({ textAnchor: 'start', direction: 'rtl' });
  });

  it('keeps the alignment its style gives', () => {
    const { scene } = drawDoc(
      doc({
        id: 't',
        shape: 'text',
        label: 'Centred',
        style: { align: 'center' },
        x: 0,
        y: 0,
      })
    );
    const [line] = texts(scene.items.find(i => i.id === 't')?.elements ?? []);
    expect(line).toMatchObject({ textAnchor: 'middle' });
  });
});

describe('a text element in Mermaid', () => {
  it('is written as Mermaid’s text block, with nothing lost', () => {
    const w = toMermaid(
      doc({ id: 'title', shape: 'text', label: 'Order flow' }, { id: 'a' })
    );
    expect(w.text).toContain('title@{ shape: text, label: "Order flow" }');
    expect(w.warnings).toEqual([]);
  });

  it('reads back as a text element', () => {
    const r = fromMermaid(
      'flowchart TD\n  title@{ shape: text, label: "Order flow" }'
    );
    if (r.status !== 'ok') throw new Error(r.status);
    expect(r.doc.nodes[0]).toMatchObject({ id: 'title', shape: 'text' });
    expect(r.warnings).toEqual([]);
  });
});

describe('a reader from before the text element', () => {
  const OLDER = { forgetValues: { 'node.shape': ['text'] } };

  it('keeps the shape and draws a rectangle round the words', () => {
    const written = doc({ id: 't', shape: 'text', label: 'Kept', x: 0, y: 0 });
    const old = asReader(OLDER, () => coerceDoc(written)).doc;
    const node = old.nodes[0] as DiagramNode;
    expect(node.shape).toBeUndefined();
    expect(node.meta).toEqual({ $drawsmith: { shape: 'text' } });
    const { scene } = drawDoc(old);
    const els = scene.items.find(i => i.id === 't')?.elements ?? [];
    expect(paths(els).length).toBeGreaterThan(0);
    expect(texts(els)[0]).toMatchObject({ text: 'Kept' });
    // This release reads it back whole.
    expect(coerceDoc(old).doc.nodes[0]).toMatchObject({ shape: 'text' });
  });
});
