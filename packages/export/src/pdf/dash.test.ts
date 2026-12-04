/* A dashed stroke starts as far into its pattern as its offset says. */
import { describe, expect, it } from 'vitest';
import { flatRoot, writePdf } from './render';
import { contentOf } from './test-dump';

async function content(attrs: string): Promise<string> {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="20" viewBox="0 0 100 20"><path d="M0,10 L100,10" fill="none" stroke="#000" stroke-width="2" ${attrs}/></svg>`;
  const { root } = flatRoot(svg, { background: false });
  return contentOf((await writePdf(root, {}, undefined)).pdf);
}

describe('dash offset', () => {
  it('starts at the pattern when no offset is given', async () => {
    expect(await content('stroke-dasharray="4 4"')).toContain('[4 4] 0 d');
  });

  it('starts as far in as the offset says', async () => {
    expect(
      await content('stroke-dasharray="4 4" stroke-dashoffset="3"')
    ).toContain('[4 4] 3 d');
  });

  it('takes a negative offset into one length of the pattern', async () => {
    expect(
      await content('stroke-dasharray="4 4" stroke-dashoffset="-3"')
    ).toContain('[4 4] 5 d');
  });
});
