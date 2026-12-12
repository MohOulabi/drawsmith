// @vitest-environment happy-dom
import { createFontSet } from '@drawsmith/core/font-set';
import { FUSTAT_700 } from '@drawsmith/core/text/faces/700';
import { createTheme } from '@drawsmith/core/theme';
import { cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { withStore } from './test-root';
import { useFontFamilies } from './use-fonts';

afterEach(cleanup);

/** A face of the bundled tables under another family's name. */
function face(family: string) {
  return { face: { ...FUSTAT_700, family, weight: 400 } };
}

function families(props: Parameters<typeof withStore>[1] = {}) {
  const { wrapper } = withStore(undefined, props);
  return renderHook(() => useFontFamilies(), { wrapper }).result.current;
}

describe('the families a font picker offers', () => {
  it('lists every key under the bundled family when no set gives a face', () => {
    const [bundled, ...rest] = families();
    expect(rest).toEqual([]);
    // Each key with no face of its own is drawn in the bundled family.
    expect(bundled?.keys).toEqual(['sans', 'serif', 'mono', 'rounded']);
  });

  it('lists a key under the family of the set it is drawn in', () => {
    const fontSet = createFontSet({
      faces: [face('Brand Serif'), face('Brand Mono')],
      keys: { serif: 'Brand Serif' },
    });
    // The theme's mono stack names the set's other family first.
    const theme = createTheme({ fonts: { mono: "'Brand Mono', monospace" } });
    const [bundled, serif, mono] = families({ fontSet, theme });
    expect(bundled?.keys).toEqual(['sans', 'rounded']);
    expect(serif).toMatchObject({ family: 'Brand Serif', keys: ['serif'] });
    expect(mono).toMatchObject({ family: 'Brand Mono', keys: ['mono'] });
  });

  it('takes the diagram’s own font from a set that gives sans', () => {
    const fontSet = createFontSet({
      faces: [face('Brand Sans')],
      keys: { sans: 'Brand Sans' },
    });
    const [bundled, sans] = families({ fontSet });
    expect(bundled?.keys).toEqual(['serif', 'mono', 'rounded']);
    expect(sans?.keys).toEqual(['sans']);
  });
});
