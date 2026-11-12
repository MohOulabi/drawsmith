/**
 * Sequence layout called directly, for tests and the drawing scripts: the
 * same steps `layoutDoc` takes for a sequence document, without the async
 * wrapper, so a test can draw one synchronously and the determinism bundle
 * never meets the dynamic import of the layered engine. Test use only.
 */
import type { Geometry, Sizes } from '../geometry/types';
import { finish } from '../layout/finish';
import { prepare } from '../layout/graph';
import type { LayoutNote } from '../layout/notes';
import { layoutSequence } from '../layout/sequence/layout-sequence';
import type { DiagramDoc } from '../model/types';
import type { ShapeRegistry } from '../shapes/registry';

/** The geometry `layoutDoc` gives a sequence document. */
export function sequenceGeometry(
  doc: DiagramDoc,
  sizes: Sizes,
  shapes: ShapeRegistry
): Geometry {
  const notes: LayoutNote[] = [];
  return finish(
    layoutSequence(
      doc,
      prepare(doc, sizes, shapes, notes),
      sizes,
      shapes,
      notes
    )
  );
}
