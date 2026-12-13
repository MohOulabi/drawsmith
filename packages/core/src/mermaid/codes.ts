/* The whole list of codes reading Mermaid reports, in a file of its own
   so that the readers, which import the adapter's list, never carry the
   parser's. */

import { PARSE_WARNING_CODES } from '../mermaid-parser';
import { ADAPTER_WARNING_CODES } from './warnings';

/** Every code reading Mermaid reports: the parser's, then the adapter's.
 *  Stable; messages are not. */
export const MERMAID_WARNING_CODES: readonly [
  ...typeof PARSE_WARNING_CODES,
  ...typeof ADAPTER_WARNING_CODES,
] = [...PARSE_WARNING_CODES, ...ADAPTER_WARNING_CODES];
