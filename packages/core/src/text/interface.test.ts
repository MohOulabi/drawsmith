import { describe, expectTypeOf, it } from 'vitest';
import type {
  FontMetrics,
  TextMeasurer,
  TextStyle,
  WrapResult,
} from './interface';

// Type-level only. The wrapper itself is tested in wrap.test.ts.
describe('text measurement interface', () => {
  it('accepts a host measurer that is not table based', () => {
    const canvasLike: TextMeasurer = {
      id: 'canvas:Host Sans',
      deterministic: false,
      measure: (text: string, style: TextStyle) =>
        text.length * style.size * 0.5,
      metrics: (style: TextStyle) => ({
        ascent: style.size * 0.8,
        descent: style.size * 0.2,
        lineGap: 0,
      }),
    };
    expectTypeOf(canvasLike.covers).toEqualTypeOf<
      ((text: string, style: TextStyle) => boolean) | undefined
    >();
    expectTypeOf(canvasLike.metrics).returns.toEqualTypeOf<FontMetrics>();
  });

  it('describes a style and a wrap result', () => {
    expectTypeOf<TextStyle>().toEqualTypeOf<{
      family?: string;
      size: number;
      weight?: number;
      italic?: boolean;
    }>();
    expectTypeOf<WrapResult>().toEqualTypeOf<{
      lines: string[];
      widths: number[];
    }>();
  });
});
