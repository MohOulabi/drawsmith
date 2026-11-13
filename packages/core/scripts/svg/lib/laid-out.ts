// The whole chain with the real layout, for the gallery: Mermaid text or a
// document in, a scene out, laid out by `layoutDoc`.
import { layoutDoc } from '../../../src/layout/index.ts';
import { fromMermaid } from '../../../src/mermaid/index.ts';
import type { DiagramDoc } from '../../../src/model/types.ts';
import { shapeRegistry } from '../../../src/shapes/registry.ts';
import { withCorners } from '../../../src/shapes/with-corners.ts';
import { measure } from '../../../src/svg/measure/measure.ts';
import { buildScene } from '../../../src/svg/scene/build.ts';
import type { Scene } from '../../../src/svg/scene/types.ts';
import { DEFAULT_FACES } from '../../../src/text/faces/default.ts';
import { createTableMeasurer } from '../../../src/text/measure.ts';
import type { Theme } from '../../../src/theme/theme.ts';
import { iconSetNamed } from './icon-sets.ts';

const measurer = createTableMeasurer(DEFAULT_FACES);

export interface LaidOut {
  /** Absent when layout declined the document or the text was not read. */
  scene?: Scene;
  doc?: DiagramDoc;
  /** Mermaid warnings and layout notes, as `code: message`. */
  notes: string[];
}

/** Lays out and builds the scene of a document, drawing icons with the
 *  set named `icons` (see `icon-sets.ts`), in `theme` (absent: the
 *  default). */
export async function sceneOf(
  doc: DiagramDoc,
  icons?: string,
  theme?: Theme
): Promise<LaidOut> {
  const shapes = theme
    ? withCorners(shapeRegistry(), theme.node.radii)
    : shapeRegistry();
  const measured = measure(doc, {
    shapes,
    measurer,
    icons: iconSetNamed(icons),
    ...(theme && { theme }),
  });
  const out = await layoutDoc(doc, measured.sizes, { shapes, worker: false });
  const notes = out.notes.map(n => `${n.code}: ${n.message}`);
  if (!out.ok) return { doc, notes };
  return {
    scene: buildScene(doc, measured, out.geometry, {
      shapes,
      ...(theme && { theme }),
    }),
    doc,
    notes,
  };
}

/** Reads Mermaid text, lays it out and builds its scene. */
export async function sceneOfMermaid(
  text: string,
  icons?: string
): Promise<LaidOut> {
  const read = fromMermaid(text);
  if (read.status !== 'ok') return { notes: [`not read: ${read.status}`] };
  const laid = await sceneOf(read.doc, icons);
  return {
    ...laid,
    notes: [
      ...read.warnings.map(w => `${w.code}: ${w.message}`),
      ...laid.notes,
    ],
  };
}
