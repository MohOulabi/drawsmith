import { describe, expect, it } from 'vitest';
import { ARROW_HEADS } from '../../model/constants';
import { DEFAULT_THEME } from '../../theme/theme';
import { samples } from '../test-docs';
import { drawDoc } from '../test-setup';
import type { SceneElement, SceneItem, ScenePath, SceneText } from './types';

function flat(elements: SceneElement[]): SceneElement[] {
  return elements.flatMap(e =>
    e.type === 'g' ? [e, ...flat(e.children)] : [e]
  );
}

/** The x and y extent of a path's points (its `x,y` pairs, and the x or
 *  y after H or V). */
function extent(d: string): { x0: number; x1: number; y0: number; y1: number } {
  const xs: number[] = [];
  const ys: number[] = [];
  for (const m of d.matchAll(/(?<!A)(-?[\d.]+),(-?[\d.]+)/g)) {
    xs.push(Number(m[1]));
    ys.push(Number(m[2]));
  }
  for (const m of d.matchAll(/H(-?[\d.]+)/g)) xs.push(Number(m[1]));
  for (const m of d.matchAll(/V(-?[\d.]+)/g)) ys.push(Number(m[1]));
  return {
    x0: Math.min(...xs),
    x1: Math.max(...xs),
    y0: Math.min(...ys),
    y1: Math.max(...ys),
  };
}

function sample(name: string) {
  const s = samples().find(x => x.name === name);
  if (!s) throw new Error(`no sample ${name}`);
  return { doc: s.doc, ...drawDoc(s.doc, { sequence: true }) };
}

describe('sequence diagrams', () => {
  const { doc, scene, measured } = sample('sequence');
  const items = (id: string): SceneItem[] =>
    scene.items.filter(i => i.id === id);
  const order = scene.items.map(i => i.part);

  it('paints bands and stems beneath the messages and their labels', () => {
    const firstEdge = order.indexOf('edge');
    expect(order.indexOf('band')).toBeLessThan(firstEdge);
    expect(order.lastIndexOf('stem')).toBeLessThan(firstEdge);
  });

  it('paints bars over the message lines and beneath every word', () => {
    const bars = new Set(
      doc.nodes
        .filter(
          n => n.lifeline !== undefined && n.messageRange && n.shape !== 'note'
        )
        .map(n => n.id)
    );
    expect(bars.size).toBeGreaterThan(0);
    const at = scene.items.map(i => ({
      bar: bars.has(i.id ?? ''),
      part: i.part,
    }));
    const firstBar = at.findIndex(i => i.bar);
    const lastBar = at.findLastIndex(i => i.bar);
    expect(order.lastIndexOf('edge')).toBeLessThan(firstBar);
    expect(lastBar).toBeLessThan(order.indexOf('edge-label'));
    expect(lastBar).toBeLessThan(
      at.findIndex(i => i.part === 'node' && !i.bar)
    );
  });

  it('backs every message label with what is behind it', () => {
    const band = items('band')[0]?.elements[0] as ScenePath;
    expect(band.fill).toBe('#e0f2fe');
    expect(band.stroke).toBe('none');
    const labels = scene.items.filter(i => i.part === 'edge-label');
    expect(labels.length).toBe(doc.edges.length);
    for (const l of labels) expect(l.elements[0]?.type).toBe('path');
    const inBand = items('m7').find(i => i.part === 'edge-label');
    expect((inBand?.elements[0] as ScenePath | undefined)?.fill).toBe(
      '#e0f2fe'
    );
  });

  it('writes a label on a band in the ink that reads on the band', () => {
    /* The band's fill is the author's and does not follow the theme, so the
       text on it must not either: the dark ink on this pale fill. */
    const inBand = items('m7').find(i => i.part === 'edge-label');
    const text = flat(inBand?.elements ?? []).find(e => e.type === 'text') as
      | SceneText
      | undefined;
    expect(text?.fill).toBe(DEFAULT_THEME.light.ink);
    const outside = scene.items.find(
      i => i.part === 'edge-label' && i.id !== 'm7'
    );
    const plain = flat(outside?.elements ?? []).find(e => e.type === 'text') as
      | SceneText
      | undefined;
    expect(plain?.fill).toBe('var(--drawsmith-ink)');
  });

  it('draws a band with no tab and no text', () => {
    const band = items('band');
    expect(band).toHaveLength(1);
    expect(flat(band[0]?.elements ?? []).some(e => e.type === 'text')).toBe(
      false
    );
  });

  it('ends a destroyed lifeline in a cross', () => {
    const stem = items('job').find(i => i.part === 'stem');
    const cross = stem?.elements[1] as ScenePath;
    expect(cross.type).toBe('path');
    expect(cross.d.match(/M/g)).toHaveLength(2);
  });

  it('colours an activation bar like its lifeline', () => {
    const bar = items('bar')[0];
    const outline = flat(bar?.elements ?? []).find(
      (e): e is ScenePath => e.type === 'path'
    );
    expect(outline?.fill).toBe('var(--drawsmith-amber-soft)');
    expect(outline?.stroke).toBe('var(--drawsmith-amber)');
  });

  it('draws an actor as a person figure above its name, with no box', () => {
    const actor = items('user').find(i => i.part === 'node');
    const paths = flat(actor?.elements ?? []).filter(
      (e): e is ScenePath => e.type === 'path'
    );
    expect(paths[0]?.fill).toBe('none');
    expect(paths[0]?.stroke).toBe('none');
    expect(paths.length).toBe(3);
    const size = measured.sizes.nodes.find(n => n.id === 'user');
    const plain = measured.sizes.nodes.find(n => n.id === 'web');
    expect(size?.h).toBeGreaterThan(plain?.h ?? 0);
  });

  it('sizes the tab from the operator and keeps the guard beside it', () => {
    const alt = items('alt')[0];
    const els = alt?.elements ?? [];
    const tab = els[1] as ScenePath;
    const texts = els.filter((e): e is SceneText => e.type === 'text');
    expect(texts.map(t => t.text)).toEqual([
      'alt',
      '[in stock]',
      '[else sold out]',
    ]);
    const box = extent(tab.d);
    expect(box.y1 - box.y0).toBe(DEFAULT_THEME.sequence.tabHeight);
    const guard = extent((els[3] as ScenePath).d);
    expect(guard.x0).toBeGreaterThan(box.x1);
  });

  it('gives layout the size of the guard and of each section label', () => {
    const alt = measured.sizes.nodes.find(n => n.id === 'alt');
    expect(alt?.guard?.w).toBeGreaterThan(0);
    expect(alt?.sections).toHaveLength(1);
    expect(alt?.sections?.[0]?.w).toBeGreaterThan(alt?.guard?.w ?? 0);
  });

  it('wraps a note over lifelines wider than an ordinary label', () => {
    const note = measured.nodes.find(n => n.id === 'note');
    expect(note?.label.w).toBeGreaterThan(DEFAULT_THEME.node.maxLabelWidth);
  });

  it('draws each kind of message end', () => {
    const heads = (id: string): ScenePath[] =>
      (items(id).find(i => i.part === 'edge')?.elements ?? []).slice(
        1
      ) as ScenePath[];
    const line = (id: string): ScenePath =>
      items(id).find(i => i.part === 'edge')?.elements[0] as ScenePath;
    expect(heads('m0').map(h => h.fill)).toEqual(['var(--drawsmith-slate)']);
    expect(heads('m1')[0]?.fill).toBe('none');
    expect(line('m3').strokeDasharray).toBeDefined();
    expect(heads('m4')[0]?.d.match(/M/g)).toHaveLength(1);
    expect(heads('m5')).toHaveLength(0);
    expect(heads('m7')).toHaveLength(2);
    expect(ARROW_HEADS).toContain('cross');
  });
});

describe('right to left', () => {
  const { scene } = sample('sequence-rtl');
  it('puts the tab on the right and the guard to its left, apart', () => {
    const f = scene.items.find(i => i.id === 'f');
    const els = f?.elements ?? [];
    const tab = els[1] as ScenePath;
    const box = extent(tab.d);
    const guard = extent((els[3] as ScenePath).d);
    expect(guard.x1).toBeLessThan(box.x0);
    expect(els[2]?.type === 'text' && els[2].text).toBe('alt');
  });
});
