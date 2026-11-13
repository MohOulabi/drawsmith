import { describe, expect, it } from 'vitest';
import { untilTextDrawn, withoutText } from './settle';

describe('waiting for an SVG image to draw its text', () => {
  it('leaves out every text element, nested or not', () => {
    const svg =
      '<svg xmlns="http://www.w3.org/2000/svg"><style>text{fill:red}</style>' +
      '<g><rect width="4" height="4"/><text x="1">a</text></g><text>b</text></svg>';
    const bare = withoutText(svg);
    expect(bare).not.toBeNull();
    expect(bare).not.toContain('<text');
    expect(bare).toContain('<rect');
    expect(bare).toContain('<style>text{fill:red}</style>');
  });

  it('says there is nothing to wait for without text', () => {
    expect(withoutText('<svg><rect width="1" height="1"/></svg>')).toBeNull();
  });

  it('waits while the text is missing, then until two draws agree', async () => {
    // As Safari draws: no text for two draws, then a first face, then all.
    const draws = [[0], [0], [1], [2], [2], [2]];
    let drawn = 0;
    let waited = 0;
    const seen = await untilTextDrawn(
      () => draws[Math.min(drawn++, draws.length - 1)] as number[],
      [0],
      async () => {
        waited++;
      }
    );
    expect(seen).toBe(true);
    expect(drawn).toBe(5);
    expect(waited).toBe(4);
  });

  it('waits once where the text is drawn at once', async () => {
    let waited = 0;
    const seen = await untilTextDrawn(
      () => [3],
      [0],
      async () => {
        waited++;
      }
    );
    expect(seen).toBe(true);
    expect(waited).toBe(1);
  });

  it('gives up after so many waits', async () => {
    let waited = 0;
    const seen = await untilTextDrawn(
      () => [0],
      [0],
      async () => {
        waited++;
      },
      5
    );
    expect(seen).toBe(false);
    expect(waited).toBe(5);
  });
});
