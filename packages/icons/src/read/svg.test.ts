import { describe, expect, it } from 'vitest';
import { readGlyph } from './svg';

const BOX: [number, number, number, number] = [0, 0, 24, 24];

function body(markup: string, mode: 'mono' | 'keep' = 'mono') {
  return readGlyph(markup, { mode, viewBox: BOX });
}

function svg(inner: string, attrs = 'viewBox="0 0 24 24"') {
  return readGlyph(
    `<svg xmlns="http://www.w3.org/2000/svg" ${attrs}>${inner}</svg>`,
    {
      mode: 'keep',
    }
  );
}

describe('readGlyph', () => {
  it('turns shapes into path data', () => {
    const r = body(
      '<rect x="2" y="2" width="20" height="8" rx="2"/><circle cx="12" cy="12" r="3"/><line x1="1" y1="1" x2="5" y2="5" stroke="currentColor"/><polygon points="0,0 4,0 2,3"/>'
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.glyph.viewBox).toEqual(BOX);
    const ds = r.glyph.paths.map(p => p.d).join(' ');
    expect(ds).toMatch(/^M4 2h16a2 2 0 0 1 2 2/);
    /* The circle overlaps the rectangle, so the two fills stay apart. */
    expect(r.glyph.paths.map(p => p.paint)).toEqual([
      'fill',
      'fill',
      'stroke',
      'fill',
    ]);
  });

  it('starts every joined piece with an absolute move', () => {
    const r = readGlyph(
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="m18 16 4-4-4-4"/><path d="m6 8-4 4 4 4"/><path d="M1 1h2"/></svg>',
      { mode: 'mono' }
    );
    expect(r.ok && r.glyph.paths.map(p => p.d)).toEqual([
      'M18 16l4 -4 -4 -4M6 8l-4 4 4 4M1 1h2',
    ]);
  });

  it('joins fills only where they cannot overlap', () => {
    const apart = readGlyph(
      '<svg viewBox="0 0 24 24"><rect x="1" y="1" width="4" height="4"/><rect x="10" y="10" width="4" height="4"/></svg>',
      { mode: 'mono' }
    );
    expect(apart.ok && apart.glyph.paths.length).toBe(1);
    const over = readGlyph(
      '<svg viewBox="0 0 24 24"><rect x="1" y="1" width="8" height="8"/><rect x="4" y="4" width="8" height="8"/></svg>',
      { mode: 'mono' }
    );
    expect(over.ok && over.glyph.paths.length).toBe(2);
  });

  it('applies transforms to the points', () => {
    const r = body(
      '<g transform="translate(10 0) scale(2)"><path d="M0 0h2v2z"/></g>'
    );
    expect(r.ok && r.glyph.paths[0]?.d).toBe('M10 0L14 0L14 4Z');
  });

  it('keeps hex colours when asked, and follows the node otherwise', () => {
    const markup =
      '<path d="M0 0h4v4z" fill="#FF9900"/><path d="M5 5h4v4z" fill="currentColor"/>';
    const keep = body(markup, 'keep');
    expect(keep.ok && keep.glyph.paths.map(p => p.color)).toEqual([
      '#ff9900',
      undefined,
    ]);
    const mono = body(markup, 'mono');
    expect(mono.ok && mono.glyph.paths.every(p => p.color === undefined)).toBe(
      true
    );
  });

  it('reads class colours and a gradient as its first stop', () => {
    const r = svg(
      '<defs><style>.a{fill:#123456}</style><linearGradient id="g"><stop offset="0" stop-color="#0078d4"/></linearGradient></defs><path class="a" d="M0 0h4v4z"/><path fill="url(#g)" d="M5 5h4v4z"/>'
    );
    expect(r.ok && r.glyph.paths.map(p => p.color)).toEqual([
      '#123456',
      '#0078d4',
    ]);
  });

  it('drops hidden shapes, clips, masks and metadata', () => {
    const r = body(
      '<title>t</title><clipPath id="c"><path d="M0 0h1v1z"/></clipPath><path d="M0 0h4v4z" clip-path="url(#c)"/><path d="M5 5h4v4z" display="none"/>'
    );
    expect(r.ok && r.glyph.paths).toHaveLength(1);
  });

  it.each([
    ['a script', '<script>alert(1)</script><path d="M0 0h4v4z"/>', 'script'],
    [
      'a script in defs',
      '<defs><script>x()</script></defs><path d="M0 0h4v4z"/>',
      'script',
    ],
    [
      'an event handler',
      '<path d="M0 0h4v4z" onload="alert(1)"/>',
      'event handler',
    ],
    [
      'an external reference',
      '<use href="https://example.com/x.svg#a"/>',
      'refers to other content',
    ],
    [
      'an xlink reference',
      '<path d="M0 0h4v4z" xlink:href="#a"/>',
      'refers to other content',
    ],
    ['an image', '<image width="4" height="4"/>', 'embeds an image'],
    [
      'an embedded document',
      '<foreignObject><div/></foreignObject>',
      'another document',
    ],
    [
      'an external paint',
      '<path d="M0 0h4v4z" fill="url(https://example.com/p)"/>',
      'outside the file',
    ],
    [
      'a javascript value',
      '<path d="M0 0h4v4z" fill="javascript:alert(1)"/>',
      'script',
    ],
    ['text', '<text>hi</text>', 'text'],
    ['an unknown element', '<blink/><path d="M0 0h4v4z"/>', '<blink>'],
  ])('refuses %s', (_, markup, reason) => {
    const r = body(markup);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toContain(reason);
  });

  it('refuses path data that is not path data', () => {
    const r = body(
      '<path d="M0 0&quot;/&gt;&lt;script&gt;alert(1)&lt;/script&gt;"/>'
    );
    expect(r.ok).toBe(false);
  });

  it('refuses an unknown entity rather than expanding it', () => {
    const r = readGlyph(
      '<!DOCTYPE svg [<!ENTITY x "M0 0h4v4z">]><svg viewBox="0 0 24 24"><path d="&x;"/></svg>',
      { mode: 'mono' }
    );
    expect(r.ok).toBe(false);
  });

  it('refuses huge paths and huge files', () => {
    const huge = `M0 0${'l1 1'.repeat(20_000)}`;
    expect(body(`<path d="${huge}"/>`).ok).toBe(false);
    expect(body(`<path d="M0 0h1v1z"/>${' '.repeat(1_100_000)}`).ok).toBe(
      false
    );
  });

  it('refuses markup that is not well formed, or draws nothing', () => {
    expect(body('<path d="M0 0h1v1z">').ok).toBe(false);
    expect(body('<g></g>').ok).toBe(false);
    expect(readGlyph('<path d="M0 0h1v1z"/>', { mode: 'mono' }).ok).toBe(false);
  });

  it('takes the view box from width and height when there is none', () => {
    const r = svg('<path d="M0 0h4v4z"/>', 'width="48" height="48"');
    expect(r.ok && r.glyph.viewBox).toEqual([0, 0, 48, 48]);
  });

  it('turns arcs into curves under a transform', () => {
    const r = body(
      '<g transform="rotate(90 12 12)"><path d="M2 12a10 10 0 0 1 20 0"/></g>'
    );
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.glyph.paths[0]?.d).toMatch(/^M12 2C/);
  });
});
