/**
 * `@drawsmith/core/mermaid`: Mermaid text in, a Drawsmith document out.
 * Flowcharts and architecture diagrams are read; other Mermaid types are
 * recognised and reported as not supported yet.
 */
export type {
  FromMermaidOptions,
  MermaidEmpty,
  MermaidImport,
  MermaidImported,
  MermaidUnsupported,
} from './from-mermaid';
export { fromMermaid } from './from-mermaid';
export type {
  ImportWarningCode,
  MermaidWarning,
  MermaidWarningCode,
} from './warnings';
export { IMPORT_WARNING_CODES } from './warnings';
