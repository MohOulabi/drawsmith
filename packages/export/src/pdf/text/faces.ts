/*
 * The faces text is set in, found by family, weight and style as CSS
 * finds them, and by the characters each file has, as a browser falls
 * back from one file of a family to the next. Files are read only when a
 * character asks for them.
 */
import { readUnicodeRange } from '../../fonts/range';
import { readFontFile, type Sfnt } from '../font/sfnt';

/** A face that can be loaded. */
export interface FaceSource {
  family: string;
  weight: number;
  italic: boolean;
  /** The characters to take from it, as `[first, last]` ranges, for a
   *  face split over several files. Absent: every one it maps. */
  ranges?: readonly (readonly [number, number])[] | undefined;
  /** The face read, once. */
  load(): Promise<Sfnt>;
}

/** A face whose file is read, so its characters can be asked. */
interface Loaded {
  source: FaceSource;
  face: Sfnt;
}

/** Turns a `unicode-range` into ranges. */
export function rangesOf(
  range: string | undefined
): [number, number][] | undefined {
  if (range === undefined) return undefined;
  const r = readUnicodeRange(range);
  return r.length ? r : undefined;
}

/** A face source over bytes or a loader, read on first use; a collection
 *  gives its face at `index`. */
export function faceSource(
  family: string,
  weight: number,
  italic: boolean,
  read: () => Promise<Uint8Array>,
  ranges?: readonly (readonly [number, number])[],
  index = 0
): FaceSource {
  let face: Promise<Sfnt> | undefined;
  return {
    family,
    weight,
    italic,
    ...(ranges ? { ranges } : {}),
    load() {
      face ??= read().then(bytes => {
        const faces = readFontFile(bytes);
        const f = faces[index] ?? faces[0];
        if (!f) throw new Error(`the font file for ${family} holds no face`);
        return f;
      });
      return face;
    },
  };
}

/** The face CSS picks for `weight` among `weights` (font matching's
 *  weight rule). */
export function pickWeight(weight: number, weights: readonly number[]): number {
  if (weights.includes(weight)) return weight;
  const below = weights.filter(w => w < weight).sort((a, b) => b - a);
  const above = weights.filter(w => w > weight).sort((a, b) => a - b);
  if (weight >= 400 && weight <= 500) {
    const between = above.filter(w => w <= 500);
    return between[0] ?? below[0] ?? (above[0] as number);
  }
  if (weight < 400) return below[0] ?? (above[0] as number);
  return above[0] ?? (below[0] as number);
}

/** The faces of every family, in the order they were given. */
export class FaceBook {
  private readonly byFamily = new Map<string, FaceSource[]>();
  private readonly loaded = new Map<FaceSource, Promise<Loaded | undefined>>();
  /** Problems reading a face, by family: the face is passed over. */
  readonly failures: Map<string, string> = new Map();

  readonly sources: readonly FaceSource[];

  constructor(sources: readonly FaceSource[]) {
    this.sources = sources;
    for (const s of sources) {
      const key = s.family.toLowerCase();
      const list = this.byFamily.get(key) ?? [];
      list.push(s);
      this.byFamily.set(key, list);
    }
  }

  has(family: string): boolean {
    return this.byFamily.has(family.toLowerCase());
  }

  /** The files of a family for a weight and style, as CSS matches them:
   *  the style first, then the weight. */
  facesFor(family: string, weight: number, italic: boolean): FaceSource[] {
    const all = this.byFamily.get(family.toLowerCase());
    if (!all) return [];
    const styled = all.filter(f => f.italic === italic);
    const pool = styled.length ? styled : all;
    const w = pickWeight(weight, [...new Set(pool.map(f => f.weight))]);
    return pool.filter(f => f.weight === w);
  }

  /** A face read, or undefined when it cannot be read. */
  async load(source: FaceSource): Promise<Sfnt | undefined> {
    let l = this.loaded.get(source);
    if (!l) {
      l = source.load().then(
        face => ({ source, face }),
        (error: unknown) => {
          this.failures.set(
            source.family,
            error instanceof Error ? error.message : String(error)
          );
          return undefined;
        }
      );
      this.loaded.set(source, l);
    }
    return (await l)?.face;
  }

  /** Whether a face has a character, within its ranges. */
  async covers(source: FaceSource, cp: number): Promise<Sfnt | undefined> {
    if (source.ranges && !source.ranges.some(([a, b]) => cp >= a && cp <= b))
      return undefined;
    const face = await this.load(source);
    return face && face.glyphOf(cp) !== 0 ? face : undefined;
  }
}
