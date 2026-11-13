import { describe, expect, it } from 'vitest';
import { FUSTAT_400 } from '../faces/400';
import {
  buildFace,
  createShaper,
  embeddingPermission,
  FontBuildError,
  faceConstant,
  faceModule,
  type HarfBuzz,
  type HbSubsetExports,
  instanceFont,
  loadShapingFont,
  parseUnicodeRange,
  readFontInfo,
  sfntTables,
  stackFaces,
  toSfnt,
  unicodeRangeOf,
} from '.';

// Node is reached through dynamic imports: core compiles without its types.
interface NodeFs {
  readFileSync(path: string): Uint8Array;
}
interface NodeZlib {
  deflateSync(data: Uint8Array): Uint8Array;
  inflateSync(data: Uint8Array): Uint8Array;
  brotliDecompressSync(data: Uint8Array): Uint8Array;
}
interface NodeModule {
  createRequire(from: string): { resolve(id: string): string };
}
const FS: string = 'node:fs';
const ZLIB: string = 'node:zlib';
const MODULE: string = 'node:module';
const HB: string = 'harfbuzzjs';
const fs = (await import(FS)) as NodeFs;
const zlib = (await import(ZLIB)) as NodeZlib;
const { createRequire } = (await import(MODULE)) as NodeModule;
const harfbuzz = (await import(HB)) as unknown as HarfBuzz;
const resolve = createRequire(
  (import.meta as unknown as { url: string }).url
).resolve;
const url = (import.meta as unknown as { url: string }).url;
const read = (rel: string): Uint8Array =>
  new Uint8Array(fs.readFileSync(new URL(rel, url).pathname));
const INTER = read('../../../fonts/InterArabic-Regular.ttf');
const FUSTAT = read('../../../fonts/Fustat-Regular.ttf');
const inflate = (d: Uint8Array) => new Uint8Array(zlib.inflateSync(d));
const brotli = (d: Uint8Array) => new Uint8Array(zlib.brotliDecompressSync(d));

/** A WOFF 1.0 file of an sfnt, each table deflated. */
function toWoff(sfnt: Uint8Array): Uint8Array {
  const tables = [...sfntTables(sfnt)];
  const packed = tables.map(([tag, data]) => {
    const z = new Uint8Array(zlib.deflateSync(data));
    return { tag, data, z: z.length < data.length ? z : data };
  });
  const head = 44 + 20 * packed.length;
  const size = packed.reduce((n, t) => n + ((t.z.length + 3) & ~3), head);
  const out = new Uint8Array(size);
  const v = new DataView(out.buffer);
  out.set([0x77, 0x4f, 0x46, 0x46]);
  v.setUint32(4, new DataView(sfnt.buffer).getUint32(0));
  v.setUint32(8, size);
  v.setUint16(12, packed.length);
  let at = head;
  packed.forEach((t, i) => {
    const e = 44 + i * 20;
    for (let k = 0; k < 4; k++) out[e + k] = t.tag.charCodeAt(k);
    v.setUint32(e + 4, at);
    v.setUint32(e + 8, t.z.length);
    v.setUint32(e + 12, t.data.length);
    out.set(t.z, at);
    at += (t.z.length + 3) & ~3;
  });
  return out;
}

// Each build shapes every pair of the font's letters with HarfBuzz.
const BUILD = 120_000;

describe('the table builder', () => {
  it(
    'builds the bundled face as the repository built it',
    () => {
      const built = buildFace(FUSTAT, { harfbuzz });
      expect(built.face.family).toBe('Fustat');
      expect([built.face.weight, built.face.italic]).toEqual([400, false]);
      expect(built.report.format).toBe('truetype');
      expect(built.report.scripts.latin).toBeGreaterThan(150);
      expect(built.report.scripts.arabic).toBeGreaterThan(150);
      expect(built.report.scripts.greek).toBe(0);
      expect(built.report.instance).toEqual({});
      // Inter Arabic behind it, for what Fustat lacks
      const behind = buildFace(INTER, {
        harfbuzz,
        family: 'Fustat',
        unicodeRange: FUSTAT_400.unicodeRange?.[1],
      });
      expect(behind.report.scripts.greek).toBeGreaterThan(50);
      expect(behind.report.scripts.cyrillic).toBeGreaterThan(200);
      expect(stackFaces([built.face, behind.face])).toEqual(FUSTAT_400);
    },
    BUILD
  );

  it(
    'reads WOFF as the font it was made from',
    () => {
      const woff = toWoff(INTER);
      const sfnt = toSfnt(woff, { inflate });
      expect([...sfntTables(sfnt).keys()]).toEqual([
        ...sfntTables(INTER).keys(),
      ]);
      for (const [tag, data] of sfntTables(INTER))
        if (tag !== 'head') expect(sfntTables(sfnt).get(tag)).toEqual(data);
      expect(() => toSfnt(woff)).toThrow(/zlib/);
    },
    BUILD
  );

  it('rebuilds a WOFF 2.0 font with transformed glyphs and metrics', () => {
    const file = new Uint8Array(
      fs.readFileSync(
        resolve(
          '@fontsource-variable/fustat/files/fustat-latin-wght-normal.woff2'
        )
      )
    );
    const sfnt = toSfnt(file, { brotli });
    const tables = sfntTables(sfnt);
    expect(tables.has('glyf') && tables.has('loca') && tables.has('hmtx')).toBe(
      true
    );
    const info = readFontInfo(sfnt);
    expect(info).toMatchObject({ family: 'Fustat', weight: 400, fsType: 0 });
    expect(info.axes).toEqual([
      { tag: 'wght', min: 200, default: 400, max: 800 },
    ]);
    const face = new harfbuzz.Face(new harfbuzz.Blob(sfnt));
    expect(face.collectUnicodes().length).toBe(213);
  });

  it(
    'builds a variable font at the weight asked, and says what it held',
    () => {
      const file = new Uint8Array(
        fs.readFileSync(
          resolve(
            '@fontsource-variable/fustat/files/fustat-latin-wght-normal.woff2'
          )
        )
      );
      const at = (weight: number) =>
        buildFace(file, { harfbuzz, brotli, weight, unicodeRange: 'U+20-7E' });
      const light = at(400);
      const bold = at(700);
      expect(bold.face.weight).toBe(700);
      expect(bold.report.instance).toEqual({ wght: 700 });
      expect(bold.face.tables[0]).not.toBe(light.face.tables[0]);
      expect(light.face.unicodeRange).toEqual(['U+0020-007E']);
      expect(() => at(900)).toThrow(/outside the font's range, 200 to 800/);
    },
    BUILD
  );

  it(
    'refuses a font that forbids embedding unless told',
    () => {
      const restricted = FUSTAT.slice();
      const os2 = sfntTables(restricted).get('OS/2') as Uint8Array;
      os2[8] = 0;
      os2[9] = 2;
      expect(() => buildFace(restricted, { harfbuzz })).toThrow(FontBuildError);
      expect(() => buildFace(restricted, { harfbuzz })).toThrow(
        /does not allow embedding \(fsType 2: restricted licence embedding/
      );
      expect(
        buildFace(restricted, { harfbuzz, allowRestricted: true }).face.tables
      ).toEqual(FUSTAT_400.tables.slice(0, 1));
    },
    BUILD
  );

  it('makes a static instance of a variable font', async () => {
    const wasm = await WebAssembly.instantiate(
      fs.readFileSync(resolve('harfbuzzjs/dist/harfbuzz-subset.wasm'))
    );
    const sub = wasm.instance.exports as unknown as HbSubsetExports;
    const variable = toSfnt(
      new Uint8Array(
        fs.readFileSync(
          resolve(
            '@fontsource-variable/fustat/files/fustat-latin-wght-normal.woff2'
          )
        )
      ),
      { brotli }
    );
    const bold = instanceFont(sub, variable, { wght: 700 });
    const info = readFontInfo(bold);
    expect(info.axes).toEqual([]);
    expect(info.weight).toBe(700);
    const units = (sfnt: Uint8Array, wght?: number) => {
      const font = loadShapingFont(harfbuzz, sfnt, wght ? { wght } : {});
      const shaper = createShaper(harfbuzz, font);
      return shaper.units(
        [...'Hamburg 700'].map(c => c.codePointAt(0) ?? 0),
        'Latn'
      );
    };
    expect(units(bold)).toBe(units(variable, 700));
    expect(units(bold)).not.toBe(units(variable));
    expect(() => instanceFont(sub, INTER, { wght: 700 })).toThrow(
      /no wght axis/
    );
  });

  it('says what embedding bits allow', () => {
    expect(embeddingPermission(0)).toEqual({
      allowed: true,
      says: 'fsType 0: installable embedding',
    });
    expect(embeddingPermission(8).allowed).toBe(true);
    expect(embeddingPermission(4 | 0x100).says).toBe(
      'fsType 260: preview and print embedding; no subsetting'
    );
    expect(embeddingPermission(0x200).allowed).toBe(false);
  });

  it('reads and writes unicode ranges', () => {
    expect(parseUnicodeRange('U+0000-00FF, U+0131, u+04??')).toEqual([
      [0, 0xff],
      [0x131, 0x131],
      [0x400, 0x4ff],
    ]);
    expect(unicodeRangeOf([0x41, 0x42, 0x43, 0x600])).toBe(
      'U+0041-0043,U+0600'
    );
    expect(() => parseUnicodeRange('A-Z')).toThrow(/bad unicode-range/);
  });

  it('stacks the files of one face and writes it as a module', () => {
    const a = {
      family: 'Brand Sans',
      weight: 700,
      italic: true,
      tables: ['a'],
    };
    const b = { ...a, tables: ['b'], unicodeRange: ['U+0600-06FF'] };
    const face = stackFaces([{ ...a, unicodeRange: ['U+0020-007E'] }, b]);
    expect(face.tables).toEqual(['a', 'b']);
    expect(faceConstant(face)).toBe('BRAND_SANS_700_ITALIC');
    expect(faceModule(face, { format: 'ts', source: 'From brand.ttf.' })).toBe(
      '// Generated by drawsmith font add. Do not edit.\n// From brand.ttf.\nimport type { FaceData } from \'@drawsmith/core/text\';\n\nexport const BRAND_SANS_700_ITALIC: FaceData = {\n  family: "Brand Sans",\n  weight: 700,\n  italic: true,\n  tables: [\n    "a",\n    "b"\n  ],\n  unicodeRange: [\n    "U+0020-007E",\n    "U+0600-06FF"\n  ]\n};\n'
    );
    expect(JSON.parse(faceModule(face, { format: 'json' }))).toEqual(face);
    expect(() => stackFaces([a, { ...a, weight: 400 }])).toThrow(/disagree/);
  });
});
