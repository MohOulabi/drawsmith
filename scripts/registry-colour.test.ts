/* The colour picker's sums, registry/src/lib/colour.ts: what it writes is
   a colour the document keeps, and a colour goes to hue, saturation and
   value and back unchanged. The modules are reached by path, as in
   registry-editor.test.ts, so the type check of these scripts does not
   walk into the registry's browser code or the engine's source. */
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = join(import.meta.dirname, '..');

interface Hsv {
  h: number;
  s: number;
  v: number;
}
interface ColourModule {
  readHex(text: string): string | null;
  hexToHsv(hex: string): Hsv;
  hsvToHex(hsv: Hsv): string;
}
interface CoreModule {
  coerceDoc(input: unknown): {
    doc: { nodes: { style?: Record<string, unknown> }[] };
  };
}
interface PatternsModule {
  HEX_COLOR_RE: RegExp;
}

const { readHex, hexToHsv, hsvToHex } = (await import(
  join(ROOT, 'registry', 'src', 'lib', 'colour.ts')
)) as ColourModule;
const { coerceDoc } = (await import(
  join(ROOT, 'packages', 'core', 'src', 'index.ts')
)) as CoreModule;
const { HEX_COLOR_RE } = (await import(
  join(ROOT, 'packages', 'core', 'src', 'schema', 'patterns.ts')
)) as PatternsModule;

describe("the colour picker's sums", () => {
  it('reads hex as a document keeps it, and nothing else', () => {
    expect(readHex('#ABC')).toBe('#aabbcc');
    expect(readHex(' 2F6F8F ')).toBe('#2f6f8f');
    expect(readHex('#2f6f8f80')).toBe('#2f6f8f80');
    for (const no of ['', '#', '#abcd', '#12345', 'red', 'var(--x)', '#ggg'])
      expect(readHex(no), no).toBeNull();
  });

  it('writes only colours the format accepts and coerceDoc keeps', () => {
    for (let i = 0; i < 400; i++) {
      const hex = hsvToHex({
        h: (i * 37) % 361,
        s: ((i * 13) % 101) / 100,
        v: ((i * 7) % 101) / 100,
      });
      expect(hex).toMatch(HEX_COLOR_RE);
      expect(hex).toMatch(/^#[0-9a-f]{6}$/);
      const { doc } = coerceDoc({
        version: 1,
        nodes: [{ id: 'a', style: { color: hex, fill: hex } }],
        edges: [],
      });
      expect(doc.nodes[0]?.style).toEqual({ color: hex, fill: hex });
    }
  });

  it('goes to hue, saturation and value and back unchanged', () => {
    for (let n = 0; n < 0x1000000; n += 0x010203 * 7) {
      const hex = `#${n.toString(16).padStart(6, '0')}`;
      expect(hsvToHex(hexToHsv(hex))).toBe(hex);
    }
    expect(hexToHsv('#ff0000')).toEqual({ h: 0, s: 1, v: 1 });
    expect(hexToHsv('#808080').s).toBe(0);
    expect(hsvToHex({ h: 360, s: 1, v: 1 })).toBe('#ff0000');
  });
});
