/*
 * What each element of the map is marked with, worked out from the live
 * readings and what the person is looking at. Marks are words the theme
 * gives a look (`theme.ts`); the page's stylesheet animates `flow`. They
 * are never written into the document, so a change of health draws no new
 * layout: only the elements whose words changed are drawn again.
 */

import type { DiagramDoc } from '@drawsmith/core';
import { blastRadius } from '../data/graph';
import type { Snapshot } from '../data/health';
import { CALLS, callId } from '../data/system';
import { busiestCalls } from './document';

export interface MarkInput {
  doc: DiagramDoc;
  snapshot: Snapshot;
  /** The service whose details are open. */
  picked?: string | null;
  /** Fade everything the picked service's failure would not reach. */
  blast?: boolean;
}

const BUSIEST = busiestCalls(CALLS);

export function marksFor(input: MarkInput): Record<string, string> {
  const { doc, snapshot, picked, blast } = input;
  const marks: Record<string, string[]> = {};
  const add = (id: string, word: string) => {
    if (!marks[id]) marks[id] = [];
    marks[id].push(word);
  };
  const statusOf = (id: string) => snapshot.readings.get(id)?.status ?? 'ok';

  for (const node of doc.nodes) {
    const status = statusOf(node.id);
    if (status !== 'ok') add(node.id, status);
  }
  for (const edge of doc.edges) {
    if (BUSIEST.has(edge.id)) add(edge.id, 'flow');
    const status = statusOf(edge.to);
    if (status === 'down') add(edge.id, 'failing');
    else if (status === 'degraded') add(edge.id, 'strained');
  }
  if (picked && doc.nodes.some(n => n.id === picked)) {
    add(picked, 'picked');
    if (blast) {
      const reach = blastRadius(picked);
      const calls = new Set([...reach.calls].map(callId));
      const groups = new Set<string>();
      for (const node of doc.nodes) {
        if (reach.services.has(node.id)) {
          if (node.group) groups.add(node.group);
        } else add(node.id, 'dim');
      }
      for (const edge of doc.edges)
        if (!calls.has(edge.id)) add(edge.id, 'dim');
      for (const group of doc.groups ?? [])
        if (!groups.has(group.id)) add(group.id, 'dim');
    }
  }
  const out: Record<string, string> = {};
  for (const [id, words] of Object.entries(marks)) out[id] = words.join(' ');
  return out;
}
