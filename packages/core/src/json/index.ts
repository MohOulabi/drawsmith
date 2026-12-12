/* The `@drawsmith/core/json` entry point: a Drawsmith document written as
   JSON text, read whole or while it is still being written. It is an entry
   of its own so a page reads JSON text that arrives without loading a
   Mermaid reader, and one that never does loads nothing. */
export type {
  FromJsonOptions,
  FromJsonResult,
  JsonEmpty,
  JsonInvalid,
  JsonRead,
  JsonWarning,
} from './from-json';
export { fromJson } from './from-json';
