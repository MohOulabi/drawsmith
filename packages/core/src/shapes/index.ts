export { BUILTIN_DEFINITIONS } from './builtins';
export { isClosedPath, portNameProblem } from './check';
export { DEFAULT_CORNERS, type ShapeCorners } from './corners';
export {
  nodeAnchors,
  type PortAnchor,
  resolvePort,
  shapeBox,
  shapePorts,
} from './ports';
export {
  createShapeRegistry,
  DEFAULT_MIN_SIZE,
  defaultShapeRegistry,
  minSizeOf,
  registerShape,
  type ShapeRegistry,
  shapeDefinitionProblem,
} from './registry';
export type {
  ShapeBox,
  ShapeDefinition,
  ShapePaint,
  ShapePart,
  ShapePort,
  ShapeSize,
} from './types';
export { withCorners } from './with-corners';
