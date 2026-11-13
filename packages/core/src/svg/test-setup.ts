/**
 * The pipeline for tests, with the deterministic table measurer and the grid
 * stand-in for layout. Test use only.
 */
import type { Geometry } from '../geometry/types';
import type { DiagramDoc } from '../model/types';
import { defaultShapeRegistry } from '../shapes/registry';
import { DEFAULT_FACES } from '../text/faces/default';
import { createTableMeasurer } from '../text/measure';
import type { Theme } from '../theme/theme';
import type { IconSet } from './icons';
import { type Measured, measure } from './measure/measure';
import { type RenderSvgOptions, renderSvg } from './render/render-svg';
import { buildScene } from './scene/build';
import type { Scene } from './scene/types';
import { gridLayout } from './test-grid';
import { sequenceGeometry } from './test-sequence';

export const MEASURER: ReturnType<typeof createTableMeasurer> =
  createTableMeasurer(DEFAULT_FACES);
export const SHAPES: typeof defaultShapeRegistry = defaultShapeRegistry;

export interface Drawn {
  measured: Measured;
  geometry: Geometry;
  scene: Scene;
  svg: string;
}

/** Measures, places on a grid, builds the scene and writes the SVG. */
export function drawDoc(
  doc: DiagramDoc,
  options: {
    columns?: number;
    theme?: Theme;
    render?: RenderSvgOptions;
    /** Lay the document out as a sequence diagram instead of on a grid. */
    sequence?: boolean;
    icons?: IconSet;
  } = {}
): Drawn {
  const measured = measure(doc, {
    shapes: SHAPES,
    measurer: MEASURER,
    theme: options.theme,
    icons: options.icons,
  });
  const geometry = options.sequence
    ? sequenceGeometry(doc, measured.sizes, SHAPES)
    : gridLayout(doc, measured.sizes, { columns: options.columns });
  const scene = buildScene(doc, measured, geometry, {
    shapes: SHAPES,
    theme: options.theme,
  });
  return { measured, geometry, scene, svg: renderSvg(scene, options.render) };
}
