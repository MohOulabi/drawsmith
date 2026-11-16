/**
 * `@drawsmith/core/mermaid`: Mermaid text in, a Drawsmith document out.
 * Flowcharts, sequence, architecture, class, ER, state, C4 and user journey
 * diagrams and mind maps are read; other types are recognised and reported as not supported yet.
 * Every type's reader is here, so `fromMermaid` never waits; a browser page
 * reads through `loadMermaid` in `@drawsmith/core/mermaid/load` instead,
 * which loads one type's reader at a time.
 */
export type {
  FromMermaidOptions,
  FromMermaidResult,
  MermaidEmpty,
  MermaidImported,
  MermaidTree,
  MermaidUnsupported,
} from './from-mermaid';
export { fromMermaid } from './from-mermaid';
export type {
  ImportWarningCode,
  MermaidWarning,
  MermaidWarningCode,
} from './warnings';
export { IMPORT_WARNING_CODES } from './warnings';
