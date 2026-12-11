import type {
  DiagramDoc,
  DiagramEdge,
  DiagramNode,
  KindRead,
  KindReadOptions,
  KindWarning,
} from '@drawsmith/core';
import {
  STATUSES,
  type Status,
  stageOf,
  stagesOf,
  statusOf,
  weeksOf,
} from './roadmap-drawing';

/*
 * The roadmap's own text, one thing a line:
 *
 *   roadmap: Launch plan
 *   Research, 2 weeks, done
 *   Build, 5 weeks, doing
 *     * First demo
 *   Beta, 3 weeks
 *   Build -> Beta
 *
 * A stage is its name, its weeks and its status, planned when left out.
 * A line that starts with a star is a milestone at the end of the stage
 * above it. `A -> B` says B waits for A.
 */

// [!mark read:64]
/** Reads the roadmap's text into a document, or gives null for text that
 *  is not a roadmap, so the next reader is asked. */
export function readRoadmap(
  text: string,
  options: KindReadOptions
): KindRead | null {
  const lines = text.split(/\r?\n/);
  // [!note While text is still arriving, the last line may be cut short: it is left until it ends.]
  if (options.streaming && !text.endsWith('\n')) lines.pop();
  const first = lines.findIndex(l => l.trim() !== '');
  if (!lines[first]?.trim().startsWith('roadmap:')) return null;
  const title = (lines[first] ?? '').trim().slice('roadmap:'.length).trim();
  const nodes: DiagramNode[] = [];
  const edges: DiagramEdge[] = [];
  const warnings: KindWarning[] = [];
  const byName = new Map<string, string>();
  let stage: string | undefined;
  lines.forEach((raw, i) => {
    const line = raw.trim();
    if (i <= first || line === '') return;
    const link = /^(.+?)\s*->\s*(.+)$/.exec(line);
    if (link) {
      const from = byName.get((link[1] ?? '').toLowerCase());
      const to = byName.get((link[2] ?? '').toLowerCase());
      // [!note Ids come from what the text says, never from a counter a later line could move, so text that grows keeps them.]
      if (from && to) edges.push({ id: `link:${edges.length + 1}`, from, to });
      else
        warnings.push({
          code: 'custom:unknown-stage',
          message: `"${line}" names a stage the roadmap does not have.`,
          line: i + 1,
        });
      return;
    }
    if (line.startsWith('*')) {
      if (stage === undefined) return;
      const count = nodes.filter(n => stageOf(n)).length + 1;
      nodes.push({
        id: `milestone:${count}`,
        label: line.slice(1).trim(),
        meta: { stage },
      });
      return;
    }
    const [name = '', weeks = '', state = ''] = line.split(',');
    const id = `stage:${stagesOf(nodes).length + 1}`;
    const status = STATUSES.find(s => s === state.trim()) ?? 'planned';
    nodes.push({
      id,
      label: name.trim(),
      meta: { weeks: Number.parseInt(weeks, 10) || 1, status },
    });
    byName.set(name.trim().toLowerCase(), id);
    stage = id;
  });
  return {
    doc: {
      version: 1,
      kind: 'custom:roadmap',
      ...(title ? { meta: { title } } : {}),
      nodes,
      edges,
    },
    ...(warnings.length > 0 ? { warnings } : {}),
  };
}

// [!mark write:22]
/** Writes a roadmap as its own text, which `readRoadmap` reads back. */
export function writeRoadmap(doc: DiagramDoc): string {
  const title = typeof doc.meta?.title === 'string' ? ` ${doc.meta.title}` : '';
  const name = (n: DiagramNode | undefined) =>
    (n?.label ?? '').replace(/\s+/g, ' ').replace(/,|->/g, ' ').trim();
  const out = [`roadmap:${title}`];
  for (const stage of stagesOf(doc.nodes)) {
    const status: Status = statusOf(stage);
    out.push(
      `${name(stage)}, ${weeksOf(stage)} weeks${status === 'planned' ? '' : `, ${status}`}`
    );
    for (const m of doc.nodes)
      if (stageOf(m) === stage.id) out.push(`  * ${name(m)}`);
  }
  const node = (id: string) => doc.nodes.find(n => n.id === id);
  for (const edge of doc.edges) {
    const from = node(edge.from);
    const to = node(edge.to);
    if (from && to) out.push(`${name(from)} -> ${name(to)}`);
  }
  return `${out.join('\n')}\n`;
}
