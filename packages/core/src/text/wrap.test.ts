import { describe, expect, it } from 'vitest';
import { DEFAULT_FACES } from './faces/default';
import { createTableMeasurer } from './measure';
import type { TextMeasurer } from './types';
import { breakUnits, GRAPHEMES, wrap, wrapLines } from './wrap';

/** Every grapheme is 10 px wide, spaces included, so rules read plainly. */
const tenPx = (s: string) => [...GRAPHEMES.segment(s)].length * 10;
const lines = (text: string, max: number) => wrapLines(text, max, tenPx);

describe('break units', () => {
  it('break after runs of white space, which stay on the unit before', () => {
    expect(breakUnits('a bc  d')).toEqual(['a ', 'bc  ', 'd']);
    expect(breakUnits('  lead')).toEqual(['  ', 'lead']);
  });

  it('never use word boundaries inside identifiers, hosts or e-mails', () => {
    expect(breakUnits('order.created api.example.com a@b.co')).toEqual([
      'order.created ',
      'api.example.com ',
      'a@b.co',
    ]);
  });

  it('break between CJK characters but not before closing or after opening punctuation', () => {
    expect(breakUnits('用户登录')).toEqual(['用', '户', '登', '录']);
    expect(breakUnits('用户、登录')).toEqual(['用', '户、', '登', '录']);
    expect(breakUnits('（用户）')).toEqual(['（用', '户）']);
    expect(breakUnits('API用户')).toEqual(['API', '用', '户']);
  });

  it('keep grapheme clusters whole', () => {
    expect(breakUnits('👩‍💻👍🏽')).toEqual(['👩‍💻👍🏽']);
  });
});

describe('wrapLines', () => {
  it('fills lines greedily and trims trailing spaces', () => {
    expect(lines('aa bb cc', 50)).toEqual(['aa bb', 'cc']);
    expect(lines('aa bb cc', 80)).toEqual(['aa bb cc']);
    expect(lines('aa   ', 20)).toEqual(['aa']);
  });

  it('fits a line exactly at the limit (<=)', () => {
    expect(lines('aaaaa', 50)).toEqual(['aaaaa']);
    expect(lines('aaaaa', 49.99)).not.toEqual(['aaaaa']);
  });

  it('keeps explicit line breaks, \\n and \\r\\n, and empty lines', () => {
    expect(lines('a\nb', 100)).toEqual(['a', 'b']);
    expect(lines('a\r\nb', 100)).toEqual(['a', 'b']);
    expect(lines('a\n\nb', 100)).toEqual(['a', '', 'b']);
    expect(lines('', 100)).toEqual(['']);
  });

  it('splits an over-long unit after / . _ - : ? & = , ; @', () => {
    expect(lines('pricing-disputes-admin', 100)).toEqual([
      'pricing-',
      'disputes-',
      'admin',
    ]);
    expect(lines('/api/v1/orders', 60)).toEqual(['/api/', 'v1/', 'orders']);
    expect(lines('user_id', 50)).toEqual(['user_', 'id']);
  });

  it('does not split inside a run of soft punctuation', () => {
    expect(lines('ab--cdef', 40)).toEqual(['ab--', 'cdef']);
    expect(lines('ab://cd', 40)).toEqual(['ab:/', '/cd']);
  });

  it('falls back to a grapheme boundary, one grapheme at least', () => {
    expect(lines('abcdefgh', 30)).toEqual(['abc', 'def', 'gh']);
    expect(lines('abc', 5)).toEqual(['a', 'b', 'c']);
    expect(lines('👩‍💻👩‍💻', 15)).toEqual(['👩‍💻', '👩‍💻']);
  });

  it('carries the remainder of a split unit on to the next words', () => {
    expect(lines('abcdefgh ij', 50)).toEqual(['abcde', 'fgh', 'ij']);
  });

  it('wraps CJK by character', () => {
    expect(lines('用户登录服务', 30)).toEqual(['用户登', '录服务']);
  });

  it('rounds the limit and the widths the same way', () => {
    const almost = (s: string) => tenPx(s) + 0.004;
    expect(wrapLines('aaaaa', 50, almost)).toEqual(['aaaaa']);
    expect(wrapLines('aaaaa', 50.004, almost)).toEqual(['aaaaa']);
    expect(wrapLines('aaaaa', 50.004, s => tenPx(s) + 0.006)).toEqual([
      'aaaa',
      'a',
    ]);
  });
});

describe('wrap', () => {
  const fixed: TextMeasurer = {
    id: 'fixed',
    deterministic: true,
    measure: (s, style) => (tenPx(s) * style.size) / 10,
    metrics: () => ({ ascent: 0, descent: 0, lineGap: 0 }),
  };

  it('works over any measurer and reports line widths', () => {
    expect(wrap('aa bb cc', 50, { size: 10 }, fixed)).toEqual({
      lines: ['aa bb', 'cc'],
      widths: [50, 20],
    });
  });

  it('gives the same lines as the measurer-free wrapper', () => {
    const m = createTableMeasurer(DEFAULT_FACES);
    const style = { size: 14, weight: 500 };
    const text =
      'Payment service: authorise, capture and refund\nخدمة المدفوعات';
    const r = wrap(text, 120, style, m);
    expect(r.lines).toEqual(wrapLines(text, 120, s => m.measure(s, style)));
    expect(r.widths).toEqual(r.lines.map(l => m.measure(l, style)));
    expect(r.widths.every(w => w <= 120)).toBe(true);
  });
});
