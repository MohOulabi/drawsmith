/**
 * `@drawsmith/core/plantuml`: PlantUML text in, a Drawsmith document out.
 * An entry of its own, so a page loads it only when PlantUML arrives.
 */
export type {
  FromPlantUMLOptions,
  FromPlantUMLResult,
  PlantUMLEmpty,
  PlantUMLImported,
  PlantUMLType,
  PlantUMLUnsupported,
} from './from-plantuml';
export { fromPlantUML, PLANTUML_TYPES } from './from-plantuml';
export type { PlantUMLWarning, PlantUMLWarningCode } from './warnings';
export { PLANTUML_WARNING_CODES } from './warnings';
