/**
 * The corpus drawn as `renderSvg` draws it, for tests and the scripts in
 * `scripts/`; nothing in the package's entries imports this. Every
 * hand-written diagram the manifest lists (the generated stress files are
 * left out) is read, measured with the table measurer, laid out by
 * `layoutDoc` in-process and built into a scene. The package compiles
 * without Node's types, so files are read through a dynamic import typed
 * with just the calls made.
 */
import {
  coerceDoc,
  type DiagramDoc,
  defaultShapeRegistry,
} from '@drawsmith/core';
import { layoutDoc } from '@drawsmith/core/layout';
import { fromMermaid } from '@drawsmith/core/mermaid';
import {
  buildScene,
  type IconSet,
  measure,
  type RenderSvgOptions,
  renderSvg,
  type Scene,
} from '@drawsmith/core/svg';
import { createTableMeasurer } from '@drawsmith/core/text';
import { DEFAULT_FACES } from '@drawsmith/core/text/faces/default';

interface NodeFs {
  readFileSync(path: string, encoding: 'utf8'): string;
}

interface NodePath {
  dirname(path: string): string;
  resolve(...paths: string[]): string;
}

interface NodeUrl {
  fileURLToPath(url: string): string;
}

const FS: string = 'node:fs';
const PATH: string = 'node:path';
const URL_: string = 'node:url';

const fs = (await import(FS)) as NodeFs;
const path = (await import(PATH)) as NodePath;
const url = (await import(URL_)) as NodeUrl;

const HERE = path.dirname(
  url.fileURLToPath((import.meta as unknown as { url: string }).url)
);

/** The repository's corpus folder. */
export const CORPUS_DIR: string = path.resolve(HERE, '../../../../corpus');

/** The bundled font files, by face. */
export const FONTS_DIR: string = path.resolve(HERE, '../../../core/fonts');

/** The five bundled faces: file, weight, italic. */
export const FONT_FILES: readonly [string, number, boolean][] = [
  ['InterArabic-Regular.ttf', 400, false],
  ['InterArabic-Medium.ttf', 500, false],
  ['InterArabic-SemiBold.ttf', 600, false],
  ['InterArabic-Bold.ttf', 700, false],
  ['InterArabic-Italic.ttf', 400, true],
];

interface ManifestEntry {
  id: string;
  path: string;
  format: 'mermaid' | 'json';
  generated?: boolean;
}

/** One corpus diagram, laid out and built into a scene. */
export interface CorpusScene {
  /** The manifest id. */
  name: string;
  scene: Scene;
}

const measurer = createTableMeasurer(DEFAULT_FACES);

/** A document laid out and built into a scene, drawing icons from
 *  `icons`, or undefined when layout declined it. */
export async function sceneOf(
  doc: DiagramDoc,
  icons?: IconSet
): Promise<Scene | undefined> {
  const shapes = defaultShapeRegistry;
  const measured = measure(doc, { shapes, measurer, icons });
  const out = await layoutDoc(doc, measured.sizes, { shapes, worker: false });
  if (!out.ok) return undefined;
  return buildScene(doc, measured, out.geometry, { shapes });
}

/** The hand-written corpus diagrams as scenes, in manifest order. */
export async function corpusScenes(): Promise<CorpusScene[]> {
  const manifest = JSON.parse(
    fs.readFileSync(path.resolve(CORPUS_DIR, 'manifest.json'), 'utf8')
  ) as { files: ManifestEntry[] };
  const out: CorpusScene[] = [];
  for (const entry of manifest.files) {
    if (entry.generated) continue;
    const text = fs.readFileSync(path.resolve(CORPUS_DIR, entry.path), 'utf8');
    let doc: DiagramDoc;
    if (entry.format === 'json') doc = coerceDoc(JSON.parse(text)).doc;
    else {
      const read = fromMermaid(text);
      if (read.status !== 'ok') continue;
      doc = read.doc;
    }
    const scene = await sceneOf(doc);
    if (scene) out.push({ name: entry.id, scene });
  }
  return out;
}

/** A scene as an SVG string. */
export function svgOf(scene: Scene, options?: RenderSvgOptions): string {
  return renderSvg(scene, options);
}

/** Reads a UTF-8 file, relative to this folder. */
export function readText(relative: string): string {
  return fs.readFileSync(path.resolve(HERE, relative), 'utf8');
}
