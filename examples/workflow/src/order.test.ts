import { describe, expect, it } from 'vitest';
import { orderKind } from './order';
import { WORDS } from './words';
import { orderStepTypes } from './workflow/step-types';

describe('the order workflow as a kind', () => {
  it('is named in the page’s language by the types’ own words', () => {
    for (const [lang, rtl, name] of [
      ['en', false, 'Workflow'],
      ['ar', true, 'سير عمل'],
    ] as const) {
      const types = orderStepTypes(rtl, WORDS[lang].labels, 6);
      const kind = orderKind(types, { loop: WORDS[lang].reasons.loop });
      expect(types.kind.label).toBe(name);
      expect(kind.label).toBe(name);
    }
  });
});
