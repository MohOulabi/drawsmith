/**
 * Ids for the document.
 *
 * Mermaid ids are kept verbatim. Ids the adapter makes up contain a `:`,
 * which no Mermaid id can (the parser ends an id at `:`), so a made-up id can
 * never collide with one written later in a streaming reply, and nothing
 * already seen has to be renamed when more text arrives.
 */
import { LIMITS } from '../model/constants';

/** A short, stable hash (FNV-1a, 32 bits) as 8 hex digits. */
function hash(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

/**
 * The id as the document can hold it: verbatim when it fits, otherwise cut
 * and suffixed with a hash of the whole, so the same long id always gives
 * the same short one and two long ids that share a start stay apart.
 */
export function fitId(id: string): string {
  if (id.length <= LIMITS.idLength) return id;
  return `${id.slice(0, LIMITS.idLength - 10)}~${hash(id)}`;
}

/** The id of the link at `index` (0-based, every link counted in source
 *  order, as `linkStyle` counts them) when it has no usable id of its own. */
export function linkId(index: number): string {
  return `link:${index}`;
}

/** The id of the subgraph at `index` (0-based, in source order) when its
 *  header gives none. */
export function subgraphId(index: number): string {
  return `subgraph:${index}`;
}
