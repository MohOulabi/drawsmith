import { describe, expect, it } from 'vitest';
import { subjectLines } from './commit-text';
import { pointerConnection } from './drag';
import { graph } from './graph';
import { parseLog } from './history';
import { inspectionBounds, overview } from './inspection';

describe('Drag origin', () => {
  it('follows the pointer while it is still inside the first or last card', () => {
    for (const x of [100, 900]) {
      const box = { x, y: 80, halfWidth: 80, halfHeight: 54 };
      for (const side of [-1, 1]) {
        const to = { x: x + side * 18, y: 84 };
        const path = pointerConnection(box, to, 'teal');
        expect(path.from).toEqual({ x: x + side * 80, y: 80 });
        expect(path.to).toEqual(to);
      }
    }
  });
  it('uses the facing edge when dragging vertically out of a column', () => {
    const box = { x: 115, y: 160, halfWidth: 100, halfHeight: 64 };
    expect(pointerConnection(box, { x: 118, y: 20 }, 'blue').from.y).toBe(96);
    expect(pointerConnection(box, { x: 118, y: 330 }, 'blue').from.y).toBe(224);
  });
});

describe('Commit inspection', () => {
  const full = { x: -26, y: -303, w: 1069, h: 726 };
  const card = { x: 777, y: -277, w: 240, h: 326 };
  it('keeps the expanded details readable without moving the overview on large screens', () => {
    const size = { width: 1051, height: 469 };
    const box = inspectionBounds(full, card, size);
    const zoom = Math.min(size.width / box.w, size.height / box.h);
    expect(zoom * 14).toBeGreaterThanOrEqual(12);
    expect(box.y).toBeLessThan(card.y);
    expect(box.y + box.h).toBeGreaterThan(card.y + card.h);
    expect(inspectionBounds(full, card, { width: 1600, height: 900 })).toEqual(
      full
    );
  });
  it('exports the entire history and omits folded detail text', () => {
    const restored = overview({
      viewBox: card,
      overview: full,
      title: 'Preview',
      description: 'Sample',
      items: [
        {
          kind: 'node',
          id: 'a',
          part: 'node',
          elements: [
            {
              type: 'g',
              className: 'commit-extra',
              children: [
                { type: 'g', className: 'folded-items', children: [] },
                { type: 'g', className: 'commit-items', children: [] },
              ],
            },
          ],
        },
      ],
    });
    expect(restored.viewBox).toEqual(full);
    expect(restored.items[0].elements[0]).toMatchObject({
      children: [{ className: 'commit-items' }],
    });
  });
});

describe('Long commit subjects', () => {
  it('reserves height for the wrapped subject and preserves its accessible text', () => {
    const subject =
      'feat(work): add Drawsmith, with source links for the open-source work';
    const history = parseLog(
      `@abcd::1234::main::Maya::${subject}\n@1234::::::Maya::Root`
    );
    for (const vertical of [false, true]) {
      const open = graph(history, 'abcd', vertical).nodes.find(
        n => n.id === 'abcd'
      );
      const lines = open?.meta?.subjectLines as string[];
      expect(lines.length).toBeGreaterThan(1);
      expect(lines.join(' ')).toBe(subject);
      expect(open?.label).toContain(subject);
      expect(open?.h).toBeGreaterThan(214);
    }
  });

  it('keeps long unbroken tokens bounded and emoji intact', () => {
    const emoji = '👩🏽‍💻';
    const lines = subjectLines(emoji.repeat(40), 162, 18, 6);
    expect(lines).toHaveLength(6);
    expect(lines.at(-1)?.endsWith('…')).toBe(true);
    for (const line of lines)
      expect(line.replaceAll(emoji, '').replace('…', '')).toBe('');
    expect(subjectLines('Fix checkout', 162, 18, 1)).toEqual(['Fix checkout']);
  });
});
