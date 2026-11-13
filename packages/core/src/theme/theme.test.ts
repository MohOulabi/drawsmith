import { describe, expect, it } from 'vitest';
import { PALETTE_KEYS } from '../model/constants';
import { contrast, isHexColor, luminance, mixOklab } from './color';
import { embeddedCss, scopedThemeCss, themeCss, themeVariables } from './css';
import { createTheme, DEFAULT_THEME, inkOnFill, softTint } from './theme';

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
    expect(DEFAULT_THEME.light.palette.teal).toBe('#0d9488');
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
        '--drawsmith-bg',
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
      ':is(.dark,[data-theme="dark"]) [data-x="1"]',
      '[data-x="1"]:is(.light,[data-theme="light"])',
      '[data-x="1"]:is(.dark,[data-theme="dark"])',
    ]);
    expect(rules[0]).toContain('--drawsmith-teal:#111111;');
    expect(rules[0]).toContain('--drawsmith-selection:#222222;');
    expect(rules[0]).toContain('--drawsmith-font-mono:Menlo;');
    expect(rules[1]).toContain('--drawsmith-teal:#eeeeee;');
    expect(rules[1]).not.toContain('--drawsmith-font');
    expect(rules[2]).toContain('--drawsmith-teal:#111111;');
    expect(rules[3]).toContain('--drawsmith-teal:#eeeeee;');
    // Every variable theme.css sets is set here too, so nothing of the
    // page's theme shows through.
    const names = (text: string): string[] =>
      [...text.matchAll(/(--drawsmith-[a-z-]+)\s*:/g)].map(m => m[1] ?? '');
    expect(new Set(names(css))).toEqual(new Set(names(themeCss(theme))));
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

  it('keeps muted text readable and apart from the ink', () => {
    for (const fill of ['#fee2e2', '#1e293b', '#0f766e']) {
      const ink = inkOnFill(DEFAULT_THEME, fill);
      expect(ink?.muted).not.toBe(ink?.ink);
      expect(contrast(ink?.muted ?? '', fill)).toBeGreaterThan(3);
    }
  });

  it('leaves a mostly transparent fill to the theme', () => {
    expect(inkOnFill(DEFAULT_THEME, '#1e293b33')).toBeUndefined();
    expect(inkOnFill(DEFAULT_THEME, '#1e293b99')?.ink).toBe(light);
  });
});
