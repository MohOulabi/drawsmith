import { describe, expect, it } from 'vitest';

import {
  clearRunStyle,
  replaceText,
  runStyleOver,
  setRunStyle,
} from './text-runs';

describe('editing runs', () => {
  const plain = { text: 'Orders API' };

  it('sets a look over a stretch, and clears it again', () => {
    const bold = setRunStyle(plain, 0, 6, { fontWeight: 700 });
    expect(bold.runs).toEqual([
      { text: 'Orders', fontWeight: 700 },
      { text: ' API' },
    ]);
    expect(clearRunStyle(bold, 0, 10)).toEqual(plain);
    expect(clearRunStyle(bold, 0, 3, ['italic'])).toEqual(bold);
  });

  it('types in the look of the character before, or after at the start', () => {
    const bold = setRunStyle(plain, 0, 6, { fontWeight: 700 });
    expect(replaceText(bold, 6, 6, 's').runs?.[0]).toEqual({
      text: 'Orderss',
      fontWeight: 700,
    });
    expect(replaceText(bold, 0, 0, 'New ').runs?.[0]?.text).toBe('New Orders');
    expect(replaceText(bold, 0, 6, 'Billing').runs?.[0]).toEqual({
      text: 'Billing',
      fontWeight: 700,
    });
  });

  it('pastes runs with their own looks', () => {
    const out = replaceText(plain, 10, 10, [{ text: ' v2', italic: true }]);
    expect(out).toEqual({
      text: 'Orders API v2',
      runs: [{ text: 'Orders API' }, { text: ' v2', italic: true }],
    });
  });

  it('tells the look over a stretch and what is mixed in it', () => {
    const value = setRunStyle(
      setRunStyle(plain, 0, 6, { fontWeight: 700, italic: true }),
      3,
      10,
      { italic: true }
    );
    expect(runStyleOver(value, 0, 10)).toEqual({
      style: { italic: true },
      mixed: ['fontWeight'],
    });
    expect(runStyleOver(value, 2, 2).style).toEqual({
      fontWeight: 700,
      italic: true,
    });
  });
});
