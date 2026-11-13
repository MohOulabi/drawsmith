import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { fontFamilies, withFamiliesOf } from '../png/font-names';
import { bundledFontDir } from './index';
import { renameFont } from './test-fonts';

const regular = new Uint8Array(
  readFileSync(`${bundledFontDir()}/InterArabicFallback-Regular.ttf`)
);

describe('font family names', () => {
  it('reads the families a font names itself', () => {
    expect(fontFamilies(regular)).toEqual(['Inter Arabic']);
    expect(fontFamilies(renameFont(regular, 'خط النسخ'))).toEqual(['خط النسخ']);
  });

  it('names none for bytes that are not a font', () => {
    expect(fontFamilies(new Uint8Array())).toEqual([]);
    expect(fontFamilies(new Uint8Array([0, 1, 0, 0, 0, 9]))).toEqual([]);
    expect(fontFamilies(regular.subarray(0, 200))).toEqual([]);
  });

  it('adds them to the families a face is available for', () => {
    const given = renameFont(regular, 'Brand');
    expect(
      withFamiliesOf({ families: { available: ['Other'] } }, [given]).families
    ).toEqual({ available: ['Other', 'Brand'] });
    const none = { scale: 2 };
    expect(withFamiliesOf(none, [])).toBe(none);
  });
});
