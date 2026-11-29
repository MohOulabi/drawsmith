// What the export scripts draw: every hand-written corpus diagram and the
// sample documents core's golden tests use, each laid out by layoutDoc and
// built into a scene, with the host's shapes a sample names.
import { samples } from '../../../core/src/svg/test-docs.ts';
import { TEST_ICON_SETS } from '../../../core/src/svg/test-icons.ts';
import { TEST_SHAPE_SETS } from '../../../core/src/svg/test-shapes.ts';
import {
  type CorpusScene,
  corpusScenes,
  sceneOf,
} from '../../src/flatten/test-corpus.ts';

/** The corpus diagrams, then the golden samples as `golden/<name>`. */
export async function allScenes(): Promise<CorpusScene[]> {
  const out = await corpusScenes();
  for (const s of samples()) {
    const scene = await sceneOf(
      s.doc,
      s.icons ? TEST_ICON_SETS[s.icons] : undefined,
      s.shapes ? TEST_SHAPE_SETS[s.shapes] : undefined
    );
    if (scene) out.push({ name: `golden/${s.name}`, scene });
  }
  return out;
}
