import {
  createTheme,
  DEFAULT_THEME,
  themeVariables,
} from '@drawsmith/core/svg';
import { describe, expect, it } from 'vitest';
import { checkFlatSvg } from './check';
import { flattenSvg } from './flatten';
import { snapWeight } from './fonts';

function svg(body: string, rootAttrs = '', style = ''): string {
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" id="d" viewBox="0 0 100 50"${rootAttrs}>` +
    (style ? `<style>${style}</style>` : '') +
    body +
    '</svg>'
  );
}

describe('variables', () => {
  it('resolves fallbacks, chains and the root rule', () => {
    const out = flattenSvg(
      svg(
        '<path d="M0,0" fill="var(--a)" stroke="var(--missing, var(--b, red))"/>' +
          '<path d="M0,0" fill="var(--nowhere,#123456)" stroke="var(--c)"/>',
        '',
        '#d{--a:var(--b);--b:#00ff00;--c:var(--c)}'
      )
    );
    expect(out).toContain('fill="#00ff00" stroke="#00ff00"');
    // A variable that refers to itself is undefined, so the stroke goes.
    expect(out).toContain('<path d="M0,0" fill="#123456"/>');
    expect(checkFlatSvg(out)).toEqual([]);
  });

  it('takes variables set in a style attribute, for that element down', () => {
    const out = flattenSvg(
      svg(
        '<g style="--x:#abcdef"><path d="M0,0" fill="var(--x)"/></g>' +
          '<path d="M1,1" fill="var(--x, #000000)"/>'
      )
    );
    expect(out).toContain('<g><path d="M0,0" fill="#abcdef"/></g>');
    expect(out).toContain('<path d="M1,1" fill="#000000"/>');
  });

  it('lets the SVG override the host and the host override the theme', () => {
    const body =
      '<path d="M0,0" fill="var(--drawsmith-ink)"/><path d="M0,0" fill="var(--drawsmith-bg)"/>' +
      '<path d="M0,0" fill="var(--drawsmith-edge)"/>';
    const out = flattenSvg(svg(body, '', '#d{--drawsmith-ink:#111111}'), {
      variables: {
        '--drawsmith-ink': '#222222',
        '--drawsmith-bg':
          'color-mix(in srgb, var(--drawsmith-ink) 50%, #ffffff)',
      },
    });
    expect(out).toContain('fill="#111111"');
    // The host's own mix sees the variables as they stand at the root.
    expect(out).toContain('fill="#888888"');
    expect(out).toContain(`fill="${DEFAULT_THEME.light.edge}"`);
  });

  it('flattens a shadow filter: its colour to a plain value, its drop shadow to older primitives', () => {
    const shadowed =
      '<g data-drawsmith-shadow="low" filter="url(#d-shadow-low)"><path d="M0,0H9V9Z" fill="#ffffff"/></g>';
    const named =
      '<defs><filter id="d-shadow-low" x="-0.125" y="-0.25" width="1.25" height="1.5">' +
      '<feDropShadow dx="0" dy="1" stdDeviation="2" flood-color="var(--drawsmith-shadow-low,#19151438)" color-interpolation-filters="sRGB"/></filter></defs>' +
      shadowed;
    const flat = (color: string): string =>
      '<defs><filter id="d-shadow-low" x="-0.125" y="-0.25" width="1.25" height="1.5">' +
      '<feGaussianBlur stdDeviation="2" color-interpolation-filters="sRGB"/>' +
      '<feOffset dx="0" dy="1" result="drawsmith-shadow-0" color-interpolation-filters="sRGB"/>' +
      `<feFlood flood-color="${color}" color-interpolation-filters="sRGB"/>` +
      '<feComposite in2="drawsmith-shadow-0" operator="in" color-interpolation-filters="sRGB"/>' +
      '<feMerge color-interpolation-filters="sRGB"><feMergeNode/><feMergeNode in="SourceGraphic"/></feMerge>' +
      '</filter></defs>' +
      shadowed;
    // The SVG's own rule wins, in the mode asked for.
    const css =
      '#d{--drawsmith-shadow-low:#11111180}@media (prefers-color-scheme:dark){#d{--drawsmith-shadow-low:#000000}}';
    const own = flattenSvg(svg(named, '', css));
    expect(own).toContain(flat('#11111180'));
    expect(checkFlatSvg(own)).toEqual([]);
    expect(flattenSvg(svg(named, '', css), { colors: 'dark' })).toContain(
      'flood-color="#000000"'
    );
    // An SVG that takes its colours from the page gets the theme's.
    expect(flattenSvg(svg(named))).toContain(
      `flood-color="${DEFAULT_THEME.light.shadows?.low}"`
    );
    expect(flattenSvg(svg(named), { colors: 'dark' })).toContain(
      `flood-color="${DEFAULT_THEME.dark.shadows?.low}"`
    );
    // A theme without the shadow leaves the colour written beside it.
    const bare = flattenSvg(svg(named), {
      theme: { ...DEFAULT_THEME, shadows: undefined },
    });
    expect(bare).toContain('flood-color="#19151438"');
    expect(checkFlatSvg(bare)).toEqual([]);
  });

  it('writes any drop shadow that names its input, and leaves one that reads the result before it', () => {
    const body =
      '<defs><filter id="f"><feOffset dx="1" result="o"/>' +
      '<feDropShadow in="o" flood-color="#000000" flood-opacity="0.5" result="r"/>' +
      '<feDropShadow dx="3"/></filter></defs>';
    const out = flattenSvg(svg(body));
    expect(out).toContain(
      '<feOffset dx="1" result="o"/>' +
        '<feGaussianBlur in="o" stdDeviation="2"/>' +
        '<feOffset dx="2" dy="2" result="drawsmith-shadow-0"/>' +
        '<feFlood flood-color="#000000" flood-opacity="0.5"/>' +
        '<feComposite in2="drawsmith-shadow-0" operator="in"/>' +
        '<feMerge result="r"><feMergeNode/><feMergeNode in="o"/></feMerge>' +
        '<feDropShadow dx="3"/>'
    );
    // What is left is said, never passed over.
    expect(checkFlatSvg(out)).toEqual(['<feDropShadow>: element left in']);
  });

  it('chooses the dark block of an SVG that follows the page', () => {
    const css =
      '#d{--drawsmith-bg:#ffffff}@media (prefers-color-scheme:dark){#d{--drawsmith-bg:#000000}}';
    const body = '<path d="M0,0" fill="var(--drawsmith-bg)"/>';
    expect(flattenSvg(svg(body, '', css))).toContain('fill="#ffffff"');
    expect(flattenSvg(svg(body, '', css), { colors: 'dark' })).toContain(
      'fill="#000000"'
    );
  });

  it('reads a dark theme chosen by a class on the root', () => {
    const css = ':root{--drawsmith-bg:#ffffff}.dark{--drawsmith-bg:#000000}';
    const body = '<path d="M0,0" fill="var(--drawsmith-bg)"/>';
    const out = flattenSvg(svg(body, ' class="drawsmith-diagram dark"', css));
    expect(out).toContain('fill="#000000"');
    expect(out).not.toContain('class=');
  });

  it("uses a host theme's colours for an SVG that carries none", () => {
    const theme = createTheme({ dark: { ink: '#fafafa' } });
    const out = flattenSvg(
      svg('<text x="0" y="0" fill="var(--drawsmith-ink)">a</text>'),
      {
        theme,
        colors: 'dark',
      }
    );
    expect(out).toContain('fill="#fafafa"');
  });
});

describe('colours', () => {
  it('mixes colour-mix with alpha and percentages that do not add up', () => {
    const out = flattenSvg(
      svg(
        '<path d="M0,0" fill="color-mix(in srgb, rgba(255,0,0,0.5), #0000ff)"/>' +
          '<path d="M0,0" fill="color-mix(in srgb, #ff0000 20%, #0000ff 30%)"/>' +
          `<path d="M0,0" fill="color-mix(in oklab, var(--drawsmith-teal) ${DEFAULT_THEME.tint.soft * 100}%, var(--drawsmith-surface))"/>`
      )
    );
    // Premultiplied: the opaque blue carries twice the weight of the red.
    expect(out).toContain('fill="rgba(85,0,170,0.75)"');
    // 20% and 30% scale to 40% and 60%, and the alpha to a half.
    expect(out).toContain('fill="rgba(102,0,153,0.5)"');
    // The tint the theme computes for a palette key is the same mix.
    const soft = new Map(themeVariables(DEFAULT_THEME, 'light')).get(
      '--drawsmith-teal-soft'
    );
    expect(out).toContain(`fill="${soft}"`);
    expect(checkFlatSvg(out)).toEqual([]);
  });

  it('refuses a colour it cannot work out', () => {
    expect(() =>
      flattenSvg(svg('<path d="M0,0" fill="color-mix(in lab, red, blue)"/>'))
    ).toThrow(/cannot work out the colour/);
  });
});

describe('fonts', () => {
  it('snaps weights to the faces by the CSS matching rules', () => {
    const faces = [400, 500, 600, 700];
    expect(snapWeight(550, faces)).toBe(600);
    expect(snapWeight(650, faces)).toBe(700);
    expect(snapWeight(450, faces)).toBe(500);
    expect(snapWeight(300, faces)).toBe(400);
    expect(snapWeight(900, faces)).toBe(700);
    expect(snapWeight(450, [400, 600])).toBe(400);
    const out = flattenSvg(
      svg(
        '<text x="0" y="0" font-weight="550">a</text>' +
          '<text x="0" y="0" font-weight="650">b</text>' +
          '<text x="0" y="0" font-weight="600" font-style="italic">c</text>' +
          '<g font-weight="700"><text x="0" y="0" font-style="italic">d</text></g>'
      )
    );
    expect(out).toContain('font-weight="600">a<');
    expect(out).toContain('font-weight="700">b<');
    // the bundled family has no italic: the upright is leaned about the
    // baseline, as a browser leans it, and set upright for the renderer
    expect(out).toContain(
      'font-weight="600" font-style="normal" transform="matrix(1 0 -0.25 1 0 0)">c<'
    );
    expect(out).toContain(
      '<g font-weight="700"><text x="0" y="0" font-style="normal" transform="matrix(1 0 -0.25 1 0 0)">d<'
    );
    expect(
      flattenSvg(svg('<text x="4" y="30" font-style="italic">e</text>'))
    ).toContain('transform="matrix(1 0 -0.25 1 7.5 0)">e<');
    // a family of the host's is left as it is
    expect(
      flattenSvg(
        svg('<text y="30" font-family="Brand" font-style="italic">f</text>'),
        { families: { available: ['Brand'] } }
      )
    ).toContain('font-style="italic">f<');
    expect(checkFlatSvg(out)).toEqual([]);
  });

  it('names the bundled family for every stack, with the emoji family after it', () => {
    const out = flattenSvg(
      svg(
        '<text x="0" y="0" font-family="var(--drawsmith-font-mono)">a</text>' +
          '<text x="0" y="0" font-family="Comic Sans MS, cursive">b</text>',
        ` style="font-family:var(--drawsmith-font,'Inter Arabic', system-ui, sans-serif);direction:ltr"`
      ),
      { families: { mono: 'Inter Arabic Mono' } }
    );
    expect(out).toContain(
      `style="font-family:Fustat, 'Inter Arabic', 'Noto Emoji'"`
    );
    expect(out).toContain(`font-family="'Inter Arabic Mono', 'Noto Emoji'">a<`);
    expect(out).toContain(
      `font-family="Fustat, 'Inter Arabic', 'Noto Emoji'">b<`
    );
    expect(
      checkFlatSvg(out, {
        families: ['Fustat', 'Inter Arabic', 'Inter Arabic Mono', 'Noto Emoji'],
      })
    ).toEqual([]);
    expect(checkFlatSvg(out)).toEqual([
      "<text>: font family 'Inter Arabic Mono' has no face",
    ]);
  });

  it('keeps a family a face is available for, with the bundled one after it', () => {
    const body =
      '<text x="0" y="0" font-family="Slanted Face">a</text>' +
      `<text x="0" y="0" font-family="'slanted face', var(--drawsmith-font)">b</text>` +
      `<text x="0" y="0" font-family="'خط النسخ', var(--drawsmith-font)">c</text>` +
      `<text x="0" y="0" font-family="'Courier New', var(--drawsmith-font)">d</text>` +
      '<text x="0" y="0" font-family="sans-serif">e</text>';
    const out = flattenSvg(svg(body), {
      families: { available: ['Slanted Face', 'خط النسخ'] },
    });
    const bundled = `Fustat, 'Inter Arabic', 'Noto Emoji'`;
    const kept = `'Slanted Face', ${bundled}`;
    expect(out).toContain(`font-family="${kept}">a<`);
    expect(out).toContain(`font-family="${kept}">b<`);
    expect(out).toContain(`font-family="'خط النسخ', ${bundled}">c<`);
    expect(out).toContain(`font-family="${bundled}">d<`);
    expect(out).toContain(`font-family="${bundled}">e<`);
    // with no face for it, a family is drawn in the bundled one, as before
    expect(flattenSvg(svg(body))).not.toContain('Slanted');
    // the check names a family that has no face
    expect(checkFlatSvg(out)).toEqual([
      "<text>: font family 'Slanted Face' has no face",
      "<text>: font family 'Slanted Face' has no face",
      "<text>: font family 'خط النسخ' has no face",
    ]);
    expect(
      checkFlatSvg(out, {
        families: [
          'Fustat',
          'Inter Arabic',
          'Noto Emoji',
          'Slanted Face',
          'خط النسخ',
        ],
      })
    ).toEqual([]);
  });

  it('keeps the family a key stack names first when a face is available', () => {
    const body =
      '<text x="0" y="0" font-family="var(--drawsmith-font-mono)">a</text>';
    const style = `#d{--drawsmith-font-mono:'Slanted Face', monospace}`;
    const available = { available: ['Slanted Face'] };
    expect(flattenSvg(svg(body, '', style), { families: available })).toContain(
      `font-family="'Slanted Face', Fustat, 'Inter Arabic', 'Noto Emoji'">a<`
    );
    // the theme's own stack names a system font, which no face is given for
    expect(flattenSvg(svg(body), { families: available })).toContain(
      `font-family="Fustat, 'Inter Arabic', 'Noto Emoji'">a<`
    );
    const theme = {
      ...DEFAULT_THEME,
      fonts: { ...DEFAULT_THEME.fonts, mono: 'Slanted Face, monospace' },
    };
    expect(flattenSvg(svg(body), { theme, families: available })).toContain(
      `font-family="'Slanted Face', Fustat, 'Inter Arabic', 'Noto Emoji'">a<`
    );
    // a family set for the key wins
    expect(
      flattenSvg(svg(body, '', style), {
        families: { ...available, mono: 'Other Mono' },
      })
    ).toContain(`font-family="'Other Mono', 'Noto Emoji'">a<`);
  });

  it('leaves emoji in the text as they are', () => {
    const out = flattenSvg(svg('<text x="0" y="0">Ship it 🚀</text>'), {
      families: { emoji: false },
    });
    expect(out).toContain('>Ship it 🚀</text>');
  });
});

describe('right-to-left text', () => {
  it('flips the anchor and isolates each line', () => {
    const out = flattenSvg(
      svg(
        '<text x="90" y="10" text-anchor="start" direction="rtl">سطر أول</text>' +
          '<text x="90" y="30" text-anchor="start" direction="rtl">سطر 2 ثانٍ</text>' +
          '<text x="50" y="40" text-anchor="middle" direction="rtl">وسط</text>' +
          '<text x="10" y="40" text-anchor="end">ltr</text>'
      )
    );
    expect(out).toContain(
      '<text x="90" y="10" text-anchor="end">&#x2067;سطر أول&#x2069;</text>'
    );
    expect(out).toContain(
      '<text x="90" y="30" text-anchor="end">&#x2067;سطر 2 ثانٍ&#x2069;</text>'
    );
    expect(out).toContain('text-anchor="middle">&#x2067;وسط&#x2069;</text>');
    expect(out).toContain('text-anchor="end">ltr</text>');
    expect(checkFlatSvg(out)).toEqual([]);
  });

  it('follows a direction inherited from a group', () => {
    const out = flattenSvg(
      svg('<g style="direction:rtl"><text x="0" y="0">نص</text></g>')
    );
    expect(out).toContain('<g><text x="0" y="0" text-anchor="end">');
  });
});

describe('background', () => {
  const body =
    '<g class="drawsmith-background" data-drawsmith-kind="background"><path d="M0,0 H100 V50 H0 Z" fill="var(--drawsmith-bg)" stroke="none"/></g>' +
    '<path d="M1,1" fill="#000000"/>';

  it('keeps the drawn background by default', () => {
    expect(flattenSvg(svg(body))).toContain(
      `fill="${DEFAULT_THEME.light.background}" stroke="none"`
    );
  });

  it('leaves it out for a transparent picture', () => {
    const out = flattenSvg(svg(body), { background: false });
    expect(out).not.toContain('data-drawsmith-kind="background"');
    expect(out).toContain('<path d="M1,1" fill="#000000"/>');
  });

  it('paints a colour of its own, even with no background drawn', () => {
    const out = flattenSvg(
      svg('<title>t</title><path d="M1,1" fill="#000000"/>'),
      {
        background: 'var(--drawsmith-surface)',
      }
    );
    expect(out).toContain(
      `<title>t</title><rect x="0" y="0" width="100" height="50" fill="${DEFAULT_THEME.light.surface}"/>`
    );
  });
});

describe('input it cannot read', () => {
  it('throws on markup that is not well-formed', () => {
    expect(() => flattenSvg('<svg><g></svg>')).toThrow(/flattenSvg/);
    expect(() => flattenSvg('<g/>')).toThrow(/no <svg> root/);
  });
});
