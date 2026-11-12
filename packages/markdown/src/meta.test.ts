import { describe, expect, it } from 'vitest';
import { parseMeta } from './meta';

describe('parseMeta', () => {
  it('reads a title in either quote, a direction and the opt-out', () => {
    expect(parseMeta('title="Checkout flow"')).toEqual({
      title: 'Checkout flow',
      nodraw: false,
    });
    expect(parseMeta("title='It is' direction=lr")).toEqual({
      title: 'It is',
      direction: 'LR',
      nodraw: false,
    });
    expect(parseMeta('nodraw')).toEqual({ nodraw: true });
    expect(parseMeta('nodraw=true title=Plain')).toEqual({
      title: 'Plain',
      nodraw: true,
    });
  });

  it('leaves what it does not know alone', () => {
    expect(parseMeta('showLineNumbers {1,3} direction=up')).toEqual({
      nodraw: false,
    });
    expect(parseMeta(undefined)).toEqual({ nodraw: false });
    expect(parseMeta(null)).toEqual({ nodraw: false });
  });
});
