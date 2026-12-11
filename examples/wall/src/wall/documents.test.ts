/* The documents the two pages are made from, checked with no browser:
   each is valid, the right to left one mirrors the left to right one, the
   wall holds every card in a frame of its own, and what the theme decides
   is left to the theme. */

import { prepareRender, renderDiagram } from '@drawsmith/core/render';
import { validateDoc } from '@drawsmith/core/validate';
import { describe, expect, it } from 'vitest';
import { CARDS, type Lang } from './cards';
import { cardDoc, frameId, SPAN, wallDoc } from './documents';
import { LOOKS, NIGHT } from './looks';

const LANGS: readonly Lang[] = ['en', 'ar'];

describe('the card documents', () => {
  it('are fifteen, each valid in both languages', () => {
    expect(CARDS).toHaveLength(15);
    for (const lang of LANGS)
      for (const card of CARDS) {
        const result = validateDoc(cardDoc(card, lang));
        expect(result.ok, `${card.id} ${lang}`).toBe(true);
      }
  });

  it('mirror every box for right to left, keeping its row', () => {
    for (const card of CARDS) {
      const en = cardDoc(card, 'en');
      const ar = cardDoc(card, 'ar');
      expect(ar.direction).toBe('RL');
      for (const [i, n] of en.nodes.entries()) {
        const m = ar.nodes[i];
        expect(m?.y).toBe(n.y);
        expect((m?.x ?? 0) + (m?.w ?? 0)).toBeCloseTo(SPAN - (n.x ?? 0), 6);
      }
    }
  });

  it('draw a planned step with a dashed outline in a shape of the library', () => {
    const planned = CARDS.flatMap(card =>
      cardDoc(card, 'en').nodes.filter(n => n.style?.dash)
    );
    expect(planned).toHaveLength(
      CARDS.flatMap(c => c.nodes.filter(n => n.planned)).length
    );
    expect(planned.length).toBeGreaterThan(0);
    for (const n of planned) expect(n.shape).toBe('round');
  });

  it('name no font where the theme gives it', () => {
    for (const card of CARDS) {
      const doc = cardDoc(card, 'en');
      const fonts = [...doc.nodes, ...doc.edges, ...(doc.groups ?? [])].map(
        e => e.style?.font
      );
      expect(fonts.every(f => f === undefined)).toBe(true);
    }
    for (const look of LOOKS) expect(look.theme.font).toBe('mono');
  });

  it('set Arabic notes in the plain face and every other word in the theme’s', () => {
    for (const card of CARDS) {
      const doc = cardDoc(card, 'ar');
      for (const n of doc.nodes)
        expect(n.style?.font).toBe(n.shape === 'text' ? 'sans' : undefined);
    }
  });

  it('are drawn dashed where they are planned', async () => {
    const card = CARDS.find(c => c.id === 'app-shell');
    if (!card) throw new Error('no app shell card');
    const drawn = await renderDiagram(cardDoc(card, 'en'), { theme: NIGHT });
    expect(drawn.status).toBe('ok');
    if (drawn.status !== 'ok') return;
    const search = drawn.svg.match(
      /<g[^>]*data-drawsmith-id="search"[\s\S]*?<\/g>/
    )?.[0];
    expect(search).toContain('stroke-dasharray');
    const shell = drawn.svg.match(
      /<g[^>]*data-drawsmith-id="shell"[\s\S]*?<\/g>/
    )?.[0];
    expect(shell).not.toContain('stroke-dasharray');
  });
});

describe('the wall', () => {
  for (const lang of LANGS)
    it(`holds every card in a frame of its own: ${lang}`, () => {
      const doc = wallDoc(lang);
      expect(validateDoc(doc).ok).toBe(true);
      const frames = (doc.groups ?? []).filter(g => /^card-\d\d$/.test(g.id));
      expect(frames.map(f => f.id)).toEqual(CARDS.map((_, i) => frameId(i)));
      const ids = [...doc.nodes, ...doc.edges, ...(doc.groups ?? [])].map(
        e => e.id
      );
      expect(new Set(ids).size).toBe(ids.length);
      expect(doc.nodes.every(n => n.group)).toBe(true);
      // A frame is fitted round its card with room of its own, never
      // stored at bounds the page worked out.
      for (const f of frames) {
        expect(f.x ?? f.y ?? f.w ?? f.h).toBeUndefined();
        expect(f.style?.padding).toBeDefined();
      }
    });

  it('fits each frame round its card with the room it asks for, all of one size', async () => {
    const out = await prepareRender(wallDoc('en'), { theme: NIGHT });
    if (out.status !== 'ok') throw new Error(out.status);
    const boxes = new Map(out.geometry.nodes.map(n => [n.id, n]));
    for (const [i, card] of CARDS.entries()) {
      const frame = out.geometry.groups?.find(g => g.id === frameId(i));
      if (!frame) throw new Error(`no frame for ${card.id}`);
      const inside = [...boxes.values()].filter(b =>
        b.id.startsWith(`${card.id}-`)
      );
      const left = Math.min(...inside.map(b => b.x));
      const right = Math.max(...inside.map(b => b.x + b.w));
      const bottom = Math.max(...inside.map(b => b.y + b.h));
      expect(left - frame.x).toBeCloseTo(28, 0);
      expect(frame.x + frame.w - right).toBeCloseTo(28, 0);
      expect(frame.y + frame.h - bottom).toBeCloseTo(26, 0);
    }
    const frames = (out.geometry.groups ?? []).filter(g =>
      /^card-\d\d$/.test(g.id)
    );
    const spread = (values: number[]) =>
      Math.max(...values) - Math.min(...values);
    expect(spread(frames.map(f => f.w))).toBeLessThanOrEqual(1);
    expect(spread(frames.map(f => f.h))).toBeLessThanOrEqual(4);
  });
});
