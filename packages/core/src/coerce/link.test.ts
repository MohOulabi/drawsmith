import { describe, expect, it } from 'vitest';
import { LIMITS } from '../model/constants';
import { coerceDoc } from './coerce';
import { isUsableLink } from './link';

describe('isUsableLink', () => {
  it('takes what a document keeps and refuses what it drops', () => {
    const cases: [string, boolean][] = [
      ['https://example.com/a?b=1', true],
      ['http://example.com', true],
      ['mailto:someone@example.com', true],
      ['/docs/page', true],
      ['#top', true],
      ['page.html', true],
      ['javascript:alert(1)', false],
      ['HTTPS://example.com', false],
      ['data:text/html,x', false],
      ['https://example.com/a b', false],
      [' https://example.com', false],
      ['', false],
      [`/${'a'.repeat(LIMITS.linkLength)}`, false],
    ];
    for (const [text, usable] of cases) {
      expect(isUsableLink(text), text).toBe(usable);
      const { doc } = coerceDoc({
        version: 1,
        nodes: [{ id: 'a', link: text }],
        edges: [],
      });
      expect(doc.nodes[0]?.link === text, text).toBe(usable);
    }
  });
});
