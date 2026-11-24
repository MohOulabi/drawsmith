/**
 * The pipeline for tests, with the deterministic table measurer and the grid
 * stand-in for layout. Test use only.
 */
import type { Geometry } from '../geometry/types';
import type { DiagramDoc } from '../model/types';
import { shapeRegistry } from '../shapes/registry';
import type { ShapeDefinition } from '../shapes/types';
import { DEFAULT_FACES } from '../text/faces/default';
import { createTableMeasurer } from '../text/measure';
import type { Theme } from '../theme/theme';
import type { IconSet } from './icons';
import { type Measured, measure } from './measure/measure';
import { type RenderSvgOptions, renderSvg } from './render/render-svg';
import { buildScene } from './scene/build';
import type { SceneTransform } from './scene/transform';
import type { Scene } from './scene/types';
import { gridLayout } from './test-grid';
import { sequenceGeometry } from './test-sequence';

export const MEASURER: ReturnType<typeof createTableMeasurer> =
  createTableMeasurer(DEFAULT_FACES);
export const SHAPES: ReturnType<typeof shapeRegistry> = shapeRegistry();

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
    /** The host's shapes to draw with. Absent: the built-ins alone. */
    shapes?: readonly ShapeDefinition[];
    transformScene?: SceneTransform;
  } = {}
): Drawn {
  const shapes = shapeRegistry(options.shapes);
  const measured = measure(doc, {
    shapes,
    measurer: MEASURER,
    theme: options.theme,
    icons: options.icons,
  });
  const geometry = options.sequence
    ? sequenceGeometry(doc, measured.sizes, shapes)
    : gridLayout(doc, measured.sizes, { columns: options.columns });
  const scene = buildScene(doc, measured, geometry, {
    shapes,
    theme: options.theme,
    transformScene: options.transformScene,
  });
  return { measured, geometry, scene, svg: renderSvg(scene, options.render) };
}
