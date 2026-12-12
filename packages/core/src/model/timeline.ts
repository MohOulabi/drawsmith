/* Whether a document has the form a Mermaid timeline is read into. */

import { isStack } from './stack';
import type { DiagramDoc, DiagramGroup } from './types';

/**
 * Whether `doc` has the form the import gives a timeline, so that
 * `toMermaid` writes it as a timeline without being told the type: no
 * lines, and a board, a stack not drawn with a rail (`GroupStyle.rail`),
 * either at the top or held with nothing but nodes of words alone (the
 * title) in a stack not drawn at the top. The board holds no node, and
 * each group it holds is a period, a stack that holds only `round` nodes
 * (its events), or a section, a stack that holds only periods. Every node
 * is an event or the title, and there is at least one period.
 */
export function isTimelineDoc(doc: DiagramDoc): boolean {
  if (doc.edges.length > 0) return false;
  const groups = doc.groups ?? [];
  const byId = new Map(groups.map(g => [g.id, g]));
  const held = (id: string): DiagramGroup[] =>
    groups.filter(g => g.group === id);
  const nodesIn = (id: string) => doc.nodes.filter(n => n.group === id);

  const board = groups.find(
    g => g.frame === false && isStack(g) && g.style?.rail !== undefined
  );
  if (!board) return false;
  const outer = board.group === undefined ? undefined : byId.get(board.group);
  if (board.group !== undefined) {
    if (!outer || outer.group !== undefined || outer.frame !== false)
      return false;
    if (!isStack(outer) || held(outer.id).length !== 1) return false;
    if (nodesIn(outer.id).some(n => n.shape !== 'text')) return false;
  }
  if (nodesIn(board.id).length > 0) return false;

  const seen = new Set<string>([board.id, ...(outer ? [outer.id] : [])]);
  let periods = 0;
  const period = (g: DiagramGroup): boolean => {
    seen.add(g.id);
    periods++;
    return (
      isStack(g) &&
      held(g.id).length === 0 &&
      nodesIn(g.id).every(n => n.shape === 'round')
    );
  };
  for (const g of held(board.id)) {
    const inner = held(g.id);
    if (inner.length === 0) {
      if (!period(g)) return false;
      continue;
    }
    // A section: a stack of periods and nothing else.
    seen.add(g.id);
    if (!isStack(g) || nodesIn(g.id).length > 0 || !inner.every(period))
      return false;
  }
  if (groups.some(g => !seen.has(g.id))) return false;
  for (const n of doc.nodes) {
    if (n.group === undefined || n.group === outer?.id) {
      if (n.shape !== 'text') return false;
    } else if (!seen.has(n.group) || n.group === board.id) return false;
  }
  return periods > 0;
}
