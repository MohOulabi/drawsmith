import { describe, expect, it } from 'vitest';
import { coerceDoc } from '../../coerce/coerce';
import { richText } from '../../svg/test-docs';
import { MEASURER } from '../../svg/test-setup';
import { fromDrawio } from '../index';
import { toDrawio } from './to-drawio';

/* Labels in several looks, written as draw.io's HTML labels and read
   back: each look draw.io's labels hold comes back, and what they do not
   is said. */
describe('the rich text document as draw.io', () => {
  it('writes each run as HTML and reads it back', async () => {
    const doc = coerceDoc(richText().doc).doc;
    const out = await toDrawio(doc, { measurer: MEASURER, themeColors: false });
    expect(out.text).toContain('&lt;b&gt;Orders&lt;/b&gt;');
    expect(out.text).toContain('&lt;strike&gt;');
    const back = await fromDrawio(out.text);
    if (back.status !== 'ok') throw new Error(back.status);
    const node = (id: string) => back.doc.nodes.find(n => n.id === id);
    expect(node('api')?.labelRuns).toEqual([
      { text: 'Orders', fontWeight: 700 },
      { text: ' API\nv2 ' },
      { text: 'beta', italic: true, textColor: '#b45309' },
    ]);
    expect(node('guide')?.labelRuns?.[1]).toEqual({
      text: 'guide',
      underline: true,
      link: 'https://example.com/guide?a=1&b=2',
    });
    expect(node('sized')?.style).toMatchObject({
      italic: true,
      strikethrough: true,
    });
    // the labels at a line's ends keep their looks too
    const calls = back.doc.edges.find(e => e.id === 'calls');
    expect(calls?.fromLabelRuns).toEqual([{ text: '1', fontWeight: 700 }]);
    // a palette key is written as the light theme's colour
    expect(calls?.toLabelRuns).toEqual([
      { text: '0..*', textColor: expect.stringMatching(/^#[0-9a-f]{6}$/) },
    ]);
    // a run that takes its label's slant away is said
    expect(out.warnings.map(w => w.code)).toContain('approximate');
  });
});
