import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import { corpusScenes, svgOf } from '../flatten/test-corpus';
import { bundledFontFiles, renderPng as renderNative } from '../node/index';
import { decodePng } from '../node/test-png';
import { initPng, renderPng } from './index';

const fonts = (): Uint8Array[] =>
  bundledFontFiles().map(f => new Uint8Array(readFileSync(f)));

/** A handful of corpus diagrams: a flowchart, right-to-left text,
 *  emoji with Chinese, Japanese and Korean, a sequence diagram, an ER
 *  diagram and a right-to-left mind map. */
const SAMPLE = [
  'flowchart-checkout-flow',
  'flowchart-rtl-financing-request',
  'flowchart-cjk-emoji-release',
  'sequence-oauth-pkce',
  'er-saas-billing',
  'mindmap-rtl-ramadan-campaign',
];

describe('renderPng in WebAssembly', () => {
  it('needs the fonts', async () => {
    await expect(
      renderPng('<svg xmlns="http://www.w3.org/2000/svg"/>', { fonts: [] })
    ).rejects.toThrow(/font files/);
    await expect(
      renderPng(
        '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>',
        {
          fonts: [
            new Uint8Array([0x77, 0x4f, 0x46, 0x46, ...new Array(60).fill(0)]),
          ],
        }
      )
    ).rejects.toThrow(/WOFF/);
  });

  it('starts from the wasm bytes it is given, once', async () => {
    const require = createRequire(import.meta.url);
    const wasm = readFileSync(
      require.resolve('@resvg/resvg-wasm/index_bg.wasm')
    );
    await initPng(new Uint8Array(wasm));
    await initPng();
  });

  it('gives the same pixels as the native binding', async () => {
    const scenes = (await corpusScenes()).filter(s => SAMPLE.includes(s.name));
    expect(scenes.map(s => s.name).sort()).toEqual([...SAMPLE].sort());
    const given = fonts();
    for (const { name, scene } of scenes)
      for (const options of [
        { scale: 1 },
        { scale: 2, colors: 'dark' as const, background: false },
      ]) {
        const svg = svgOf(scene);
        const wasm = decodePng(
          (await renderPng(svg, { ...options, fonts: given })).png
        );
        const native = decodePng((await renderNative(svg, options)).png);
        expect([wasm.width, wasm.height], name).toEqual([
          native.width,
          native.height,
        ]);
        expect(
          Buffer.from(wasm.data).equals(Buffer.from(native.data)),
          `${name} at ${options.scale}x`
        ).toBe(true);
      }
  });

  it('says which bytes are not a font, and which characters no font has', async () => {
    const svg =
      '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="30"><text x="4" y="20" font-family="Fustat">Hi 日本</text></svg>';
    const given = fonts();
    const plain = await renderPng(svg, { fonts: given });
    expect(plain.warnings.map(w => w.code)).toEqual(['glyph-missing']);
    expect(plain.warnings[0]?.message).toContain('U+65E5');
    expect(plain.warnings[0]?.message).toContain('in fonts');
    const junk = await renderPng(svg, {
      fonts: [...given, new Uint8Array(64)],
    });
    expect(junk.warnings.map(w => [w.from, w.code])).toEqual([
      ['png', 'font-unreadable'],
      ['png', 'glyph-missing'],
    ]);
    expect(junk.warnings[0]?.message).toContain(`fonts[${given.length}]`);
    expect(Buffer.compare(junk.png, plain.png)).toBe(0);
  });
});
