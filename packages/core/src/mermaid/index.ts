/**
 * `@drawsmith/core/mermaid`: Mermaid text in, a Drawsmith document out.
 * Flowcharts, sequence, architecture, class, ER and state diagrams are
 * read; other types are recognised and reported as not supported yet.
 */
export type {
  FromMermaidOptions,
  MermaidEmpty,
  MermaidImport,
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
