import { describe, expect, it } from 'vitest';
import { PALETTE_KEYS } from '../model/constants';
import { contrast, isHexColor, luminance, mixOklab } from './color';
import { embeddedCss, scopedThemeCss, themeCss, themeVariables } from './css';
import { shadowLooks, shadowMissing, shadowVariables } from './shadows';
import {
  createTheme,
  DEFAULT_THEME,
  faintTint,
  hexInkShare,
  inkOnFill,
  inkTint,
  onTint,
  softTint,
  TEXT_CONTRAST,
  themeSwatches,
} from './theme';

describe('mixOklab', () => {
  it('gives the base at 0 and the colour at 1', () => {
    expect(mixOklab('#0d9488', '#ffffff', 0)).toBe('#ffffff');
    expect(mixOklab('#0d9488', '#ffffff', 1)).toBe('#0d9488');
  });

  it('mixes black and white to the Oklab middle grey', () => {
    // Oklab L 0.5 is sRGB 0.389, which is 99 out of 255.
    expect(mixOklab('#000000', '#ffffff', 0.5)).toBe('#636363');
  });

  it('reads short hex colours and keeps alpha', () => {
    expect(mixOklab('#fff', '#000', 1)).toBe('#ffffff');
    expect(mixOklab('#ff000080', '#ff0000', 1)).toBe('#ff000080');
  });

  it('refuses what is not a hex colour', () => {
    expect(() => mixOklab('teal', '#fff', 0.5)).toThrow();
    expect(isHexColor('#12345')).toBe(false);
    expect(isHexColor('#123456')).toBe(true);
  });
});

describe('the theme', () => {
  it('has a soft tint between the colour and the surface', () => {
    const tint = softTint(DEFAULT_THEME, 'light', 'teal');
    expect(isHexColor(tint)).toBe(true);
    expect(tint).not.toBe('#ffffff');
    expect(tint).not.toBe(DEFAULT_THEME.light.palette.teal);
  });

  it('is derived by overriding fields at any depth', () => {
    const t = createTheme({
      node: { fontSize: 16 },
      light: { palette: { teal: '#0f766e' } },
    });
    expect(t.node.fontSize).toBe(16);
    expect(t.node.padding).toBe(DEFAULT_THEME.node.padding);
    expect(t.light.palette.teal).toBe('#0f766e');
    expect(t.light.palette.rose).toBe(DEFAULT_THEME.light.palette.rose);
    expect(DEFAULT_THEME.light.palette.teal).toBe('#387e7e');
    const vars = new Map(themeVariables(t, 'light'));
    expect(vars.get('--drawsmith-teal-soft')).toBe(
      softTint(t, 'light', 'teal')
    );
  });

  it('names every palette colour and both tints in each mode', () => {
    for (const mode of ['light', 'dark'] as const) {
      const vars = new Map(themeVariables(DEFAULT_THEME, mode));
      for (const key of PALETTE_KEYS)
        for (const name of [
          `--drawsmith-${key}`,
          `--drawsmith-${key}-soft`,
          `--drawsmith-${key}-faint`,
        ])
          expect(isHexColor(vars.get(name) ?? '')).toBe(true);
      for (const name of [
        '--drawsmith-background',
        '--drawsmith-surface',
        '--drawsmith-ink',
        '--drawsmith-muted',
        '--drawsmith-edge',
      ])
        expect(vars.has(name)).toBe(true);
    }
  });

  it('publishes the stylesheet generated from the default theme', async () => {
    await expect(themeCss(DEFAULT_THEME)).toMatchFileSnapshot(
      /* Not .css: the formatter would rewrite it. */
      './__golden__/theme.css.txt'
    );
  });

  it("answers a root that says system with the reader's setting, in the colours of the named modes", () => {
    const css = themeCss(DEFAULT_THEME);
    const bodyAt = (at: number): string => {
      const start = css.indexOf('{', at) + 1;
      return css.slice(start, css.indexOf('}', start)).replace(/\s+/g, ' ');
    };
    const system = ':where([data-drawsmith-mode="system"]) {';
    const light = css.indexOf(system);
    const media = css.indexOf('@media (prefers-color-scheme: dark) {\n  ');
    expect(light).toBeGreaterThan(css.indexOf('.dark,'));
    expect(css.indexOf(system, media)).toBe(media + 40);
    expect(bodyAt(light)).toBe(bodyAt(css.indexOf(':root,')));
    expect(bodyAt(media + 40)).toBe(bodyAt(css.indexOf('.dark,')));
  });

  it('scopes a theme to a root that says system only when asked', () => {
    const theme = createTheme({ dark: { palette: { teal: '#eeeeee' } } });
    const plain = scopedThemeCss(theme, '[data-x]');
    expect(scopedThemeCss(theme, '[data-x]', 'light')).toBe(plain);
    expect(scopedThemeCss(theme, '[data-x]', 'page')).toBe(plain);
    const css = scopedThemeCss(theme, '[data-x]', 'system');
    const rule = '[data-x][data-drawsmith-mode="system"]{';
    const at = css.indexOf(rule);
    expect(at).toBeGreaterThan(-1);
    expect(css.slice(0, at)).toBe(plain.slice(0, at));
    expect(css.slice(at)).toMatch(
      /^\[data-x\]\[data-drawsmith-mode="system"\]\{[^}]*--drawsmith-teal:#[0-9a-f]+;[^}]*\}@media \(prefers-color-scheme:dark\)\{\[data-x\]\[data-drawsmith-mode="system"\]\{[^}]*--drawsmith-teal:#eeeeee;[^}]*\}\}/
    );
  });

  it('scopes embedded colours to the diagram', () => {
    expect(embeddedCss(DEFAULT_THEME, 'page', 'x')).toBe('');
    const light = embeddedCss(DEFAULT_THEME, 'light', 'd1');
    expect(light.startsWith('#d1{')).toBe(true);
    expect(light).toContain(
      `--drawsmith-teal:${DEFAULT_THEME.light.palette.teal};`
    );
    expect(light).not.toContain('@media');
    const dark = embeddedCss(DEFAULT_THEME, 'dark', 'd1');
    expect(dark).toContain(
      `--drawsmith-teal:${DEFAULT_THEME.dark.palette.teal};`
    );
    const system = embeddedCss(DEFAULT_THEME, 'system', 'd1');
    expect(system).toContain('@media (prefers-color-scheme:dark){#d1{');
  });

  it('gives the page the editor colours, and a standalone SVG none', () => {
    const css = themeCss(DEFAULT_THEME);
    expect(css).toContain(
      `--drawsmith-selection: ${DEFAULT_THEME.light.selection};`
    );
    expect(css).toContain(
      `--drawsmith-selection: ${DEFAULT_THEME.dark.selection};`
    );
    expect(css).toContain(`--drawsmith-guide: ${DEFAULT_THEME.light.guide};`);
    expect(css).toContain(`--drawsmith-guide: ${DEFAULT_THEME.dark.guide};`);
    const embedded = embeddedCss(DEFAULT_THEME, 'system', 'd1');
    expect(embedded).not.toContain('--drawsmith-selection');
    expect(embedded).not.toContain('--drawsmith-guide');
  });

  it('scopes a theme to the elements a selector names', () => {
    const theme = createTheme({
      light: { palette: { teal: '#111111' }, selection: '#222222' },
      dark: { palette: { teal: '#eeeeee' } },
      fonts: { mono: 'Menlo' },
    });
    const css = scopedThemeCss(theme, '[data-x="1"]');
    const rules = css.split('}').filter(Boolean);
    expect(rules.map(r => r.slice(0, r.indexOf('{')))).toEqual([
      '[data-x="1"]',
      ':is(.dark,[data-theme="dark"],[data-drawsmith-mode="dark"]) [data-x="1"]',
      '[data-x="1"]:is(.light,[data-theme="light"],[data-drawsmith-mode="light"])',
      '[data-x="1"]:is(.dark,[data-theme="dark"],[data-drawsmith-mode="dark"])',
    ]);
    expect(rules[0]).toContain('--drawsmith-teal:#111111;');
    expect(rules[0]).toContain('--drawsmith-selection:#222222;');
    expect(rules[0]).toContain('--drawsmith-font-mono:Menlo;');
    expect(rules[1]).toContain('--drawsmith-teal:#eeeeee;');
    expect(rules[1]).not.toContain('--drawsmith-font');
    expect(rules[2]).toContain('--drawsmith-teal:#111111;');
    expect(rules[3]).toContain('--drawsmith-teal:#eeeeee;');
    // Every variable theme.css sets is set here too, so nothing of the
    // page's theme shows through, but the editor's colours the theme keeps
    // as the default's: the dark selection and the guides.
    const names = (text: string): string[] =>
      [...text.matchAll(/(--drawsmith-[a-z-]+)\s*:/g)].map(m => m[1] ?? '');
    const all = new Set(names(themeCss(theme)));
    all.delete('--drawsmith-guide');
    expect(new Set(names(css))).toEqual(all);
    expect(rules[1]).not.toContain('--drawsmith-selection');
    expect(rules[3]).not.toContain('--drawsmith-selection');
  });

  it("leaves the editor's colours to the page where the theme keeps the default ones", () => {
    // A theme that chooses only other fonts lets a page's own selection
    // colour, such as a design system's token, reach the editor.
    const css = scopedThemeCss(
      createTheme({ fonts: { mono: 'Menlo' } }),
      '[data-x]'
    );
    expect(css).not.toContain('--drawsmith-selection');
    expect(css).not.toContain('--drawsmith-guide');
    const dark = scopedThemeCss(
      createTheme({ dark: { selection: '#86b0d5', guide: '#86b0d5' } }),
      '[data-x]'
    ).split('}');
    expect(dark[0]).not.toContain('--drawsmith-selection');
    expect(dark[1]).toContain('--drawsmith-selection:#86b0d5;');
    expect(dark[1]).toContain('--drawsmith-guide:#86b0d5;');
  });
});

describe("the theme's shadows", () => {
  it('has a low and a high one by default, in both modes', () => {
    expect(shadowLooks(DEFAULT_THEME).map(([name]) => name)).toEqual([
      'low',
      'high',
    ]);
    expect(shadowVariables(DEFAULT_THEME, 'light')).toEqual([
      ['--drawsmith-shadow-low', DEFAULT_THEME.light.shadows?.low],
      ['--drawsmith-shadow-high', DEFAULT_THEME.light.shadows?.high],
    ]);
    expect(shadowVariables(DEFAULT_THEME, 'dark', ['high'])).toEqual([
      ['--drawsmith-shadow-high', DEFAULT_THEME.dark.shadows?.high],
    ]);
  });

  it('writes them into the page stylesheet and a scoped one', () => {
    const css = themeCss(DEFAULT_THEME);
    expect(css).toContain('--drawsmith-shadow-low: #19151438;');
    expect(css).toContain('--drawsmith-shadow-high: #000000;');
    const theme = createTheme({
      shadows: { glow: { x: 0, y: 0, blur: 12 } },
      light: { shadows: { glow: '#3f6e9455' } },
      dark: { shadows: { glow: '#86b0d588' } },
    });
    const rules = scopedThemeCss(theme, '[data-x]').split('}');
    expect(rules[0]).toContain('--drawsmith-shadow-glow:#3f6e9455;');
    expect(rules[1]).toContain('--drawsmith-shadow-glow:#86b0d588;');
    expect(rules[1]).toContain('--drawsmith-shadow-low:#000000;');
  });

  it("gives a mode without a colour the other mode's", () => {
    const theme = createTheme({
      shadows: {
        glow: { x: 0, y: 0, blur: 12 },
        night: { x: 1, y: 1, blur: 0 },
      },
      light: { shadows: { glow: '#3f6e9455' } },
      dark: { shadows: { night: '#000' } },
    });
    const looks = new Map(shadowLooks(theme));
    expect(looks.get('glow')).toEqual({
      x: 0,
      y: 0,
      blur: 12,
      light: '#3f6e9455',
      dark: '#3f6e9455',
    });
    expect(looks.get('night')?.light).toBe('#000');
    expect(shadowMissing(theme, 'glow')).toBeUndefined();
  });

  it('leaves out what cannot be drawn, and says why', () => {
    const theme = createTheme({
      shadows: {
        'no colour': { x: 0, y: 0, blur: 2 },
        bare: { x: 0, y: 0, blur: 2 },
        far: { x: 65, y: 0, blur: 2 },
        wide: { x: 0, y: 0, blur: 64.5 },
        odd: { x: 0, y: Number.NaN, blur: 2 },
        edge: { x: -64, y: 64, blur: 64 },
      },
      light: {
        shadows: {
          'no colour': '#000',
          far: '#000',
          wide: '#000',
          odd: '#000',
          edge: '#000',
          bare: 'black',
          orphan: '#000',
        },
      },
    });
    expect(shadowLooks(theme).map(([name]) => name)).toEqual([
      'low',
      'high',
      'edge',
    ]);
    expect(shadowMissing(theme, 'orphan')).toBe('defines no shadow "orphan"');
    expect(shadowMissing(theme, 'toString')).toBe(
      'defines no shadow "toString"'
    );
    expect(shadowMissing(theme, 'bare')).toBe(
      'gives the shadow "bare" no colour'
    );
    expect(shadowMissing(theme, 'far')).toBe(
      'gives the shadow "far" numbers that cannot be drawn'
    );
    expect(shadowLooks(theme)).toBe(shadowLooks(theme));
  });

  it('is nothing for a theme that has none', () => {
    const theme = { ...DEFAULT_THEME, shadows: undefined };
    expect(shadowLooks(theme)).toEqual([]);
    expect(themeCss(theme)).not.toContain('--drawsmith-shadow');
  });
});

describe('ink on an author fill', () => {
  const dark = DEFAULT_THEME.light.ink;
  const light = DEFAULT_THEME.dark.ink;

  it('measures contrast the WCAG way', () => {
    expect(luminance('#ffffff')).toBe(1);
    expect(luminance('#000000')).toBe(0);
    expect(contrast('#000000', '#ffffff')).toBe(21);
    expect(contrast('#777777', '#777777')).toBe(1);
  });

  it('picks the dark ink on a light fill and the light ink on a dark one', () => {
    expect(inkOnFill(DEFAULT_THEME, '#fee2e2')?.ink).toBe(dark);
    expect(inkOnFill(DEFAULT_THEME, '#fef3c7')?.ink).toBe(dark);
    expect(inkOnFill(DEFAULT_THEME, '#1e293b')?.ink).toBe(light);
    expect(inkOnFill(DEFAULT_THEME, '#0f766e')?.ink).toBe(light);
    expect(inkOnFill(DEFAULT_THEME, '#000')?.ink).toBe(light);
  });

  it('keeps muted text readable, and apart from the ink where there is room', () => {
    for (const fill of ['#fee2e2', '#1e293b', '#0f766e', '#7f7f7f']) {
      const ink = inkOnFill(DEFAULT_THEME, fill);
      const room = contrast(ink?.ink ?? '', fill) > TEXT_CONTRAST + 0.5;
      expect(ink?.muted !== ink?.ink).toBe(room);
      expect(contrast(ink?.muted ?? '', fill)).toBeGreaterThanOrEqual(
        Math.min(TEXT_CONTRAST, contrast(ink?.ink ?? '', fill))
      );
    }
  });

  it('leaves a mostly transparent fill to the theme', () => {
    expect(inkOnFill(DEFAULT_THEME, '#1e293b33')).toBeUndefined();
    // Over the light ground this navy shows grey, which the theme's own
    // ink (dark there, light in dark mode) reads on better than either
    // fixed ink.
    expect(inkOnFill(DEFAULT_THEME, '#1e293b99')).toBeUndefined();
    expect(inkOnFill(DEFAULT_THEME, '#1e293bdd')?.ink).toBe(light);
  });
});

describe('text in a colour', () => {
  it('gives every palette colour a text form that reads on its tints and the ground', () => {
    for (const mode of ['light', 'dark'] as const)
      for (const key of PALETTE_KEYS) {
        const c = DEFAULT_THEME[mode];
        const text = inkTint(DEFAULT_THEME, mode, key);
        for (const ground of [
          c.background,
          softTint(DEFAULT_THEME, mode, key),
          faintTint(DEFAULT_THEME, mode, key),
        ])
          expect(contrast(text, ground)).toBeGreaterThanOrEqual(TEXT_CONTRAST);
      }
  });

  it('leaves a colour that already reads as it is', () => {
    expect(inkTint(DEFAULT_THEME, 'light', 'indigo')).toBe(
      DEFAULT_THEME.light.palette.indigo
    );
    expect(inkTint(DEFAULT_THEME, 'dark', 'amber')).toBe(
      DEFAULT_THEME.dark.palette.amber
    );
  });

  it('darkens a light colour towards the ink, no further than it must', () => {
    const graphite = inkTint(DEFAULT_THEME, 'light', 'slate');
    expect(graphite).not.toBe(DEFAULT_THEME.light.palette.slate);
    const ground = softTint(DEFAULT_THEME, 'light', 'slate');
    expect(contrast(graphite, ground)).toBeLessThan(TEXT_CONTRAST + 0.3);
  });

  it('falls back to muted ink where the colour would be mostly ink', () => {
    const pale = createTheme({ light: { palette: { amber: '#fff8e0' } } });
    expect(inkTint(pale, 'light', 'amber')).toBe(pale.light.muted);
  });

  it('finds one share of ink for a hex colour that serves both modes', () => {
    const share = hexInkShare(DEFAULT_THEME, '#7f7f7f');
    expect(share).toBeGreaterThan(0);
    expect(share).toBeLessThanOrEqual(0.5);
    expect(hexInkShare(DEFAULT_THEME, '#fffbe6')).toBeUndefined();
  });

  it('puts on a palette fill the ink that reads better on it', () => {
    expect(onTint(DEFAULT_THEME, 'light', 'indigo')).toBe(
      DEFAULT_THEME.dark.ink
    );
    expect(onTint(DEFAULT_THEME, 'dark', 'indigo')).toBe(
      DEFAULT_THEME.light.ink
    );
  });
});

describe("a theme's swatches", () => {
  it('are each palette key with the values its variables take in both modes', () => {
    const theme = createTheme({ paletteNames: { rose: 'Madder' } });
    const swatches = themeSwatches(theme);
    expect(swatches.map(s => s.key)).toEqual([...PALETTE_KEYS]);
    for (const mode of ['light', 'dark'] as const) {
      const vars = new Map(themeVariables(theme, mode));
      for (const s of swatches) {
        expect(s[mode]).toEqual({
          color: vars.get(`--drawsmith-${s.key}`),
          ink: vars.get(`--drawsmith-${s.key}-ink`),
          on: vars.get(`--drawsmith-${s.key}-on`),
        });
      }
    }
    expect(swatches.find(s => s.key === 'rose')?.name).toBe('Madder');
    expect(swatches.find(s => s.key === 'teal')?.name).toBe('teal');
  });
});
