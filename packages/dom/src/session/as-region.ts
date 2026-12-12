// A document whose own rule seats every node (a mind map, a sequence
// diagram, a host's layout that places its own nodes) is edited as one
// region on a free canvas: these are the ops that turn the one form into
// the other, written in with the places on load so they are no undo step.

import type { DiagramDoc, HostLayouts } from '@drawsmith/core';
import { editingOf } from '@drawsmith/core/document';
import { asRegion, type Op } from '@drawsmith/core/edit';

/**
 * `doc` in the form the session edits it in: `doc` itself where its
 * canvas is free already; for a document with no node yet, whose first
 * topic or lifeline comes by the diagram's own keys and is made a region
 * in the step that adds it; and where only the host's default layout
 * seats it (`defaultLayout`), which the host may change while it is
 * edited, so it is never written into the document. A document of a
 * host's kind is edited whole unless the kind's things are always one
 * unit (`Kind.grouped`), when it is made one region too. Otherwise one
 * region, whose id is `id` where given.
 */
export function editedForm(
  doc: DiagramDoc,
  host?: HostLayouts,
  id?: string
): DiagramDoc {
  if (doc.nodes.length === 0) return doc;
  const own = host?.layouts ? { layouts: host.layouts } : {};
  // A document of a kind that is always one unit is made a region; one
  // of any other kind is edited whole, by the kind.
  const always =
    doc.kind !== undefined &&
    Array.isArray(host?.kinds) &&
    host.kinds.some(k => k?.name === doc.kind && k.grouped === 'always');
  if (!always && editingOf(doc, null, own).byPosition) return doc;
  return asRegion(doc, host, id);
}

/**
 * `doc` as the session edits it (`editedForm`), and the ops that make it
 * so from `doc`: none where it is `doc` itself.
 */
export function asEdited(
  doc: DiagramDoc,
  host?: HostLayouts
): { doc: DiagramDoc; ops: Op[] } {
  const next = editedForm(doc, host);
  if (next === doc) return { doc, ops: [] };
  const ops: Op[] = [];
  const was = doc as unknown as Record<string, unknown>;
  const now = next as unknown as Record<string, unknown>;
  const set: Record<string, unknown> = {};
  const unset: string[] = [];
  for (const key of new Set([...Object.keys(was), ...Object.keys(now)])) {
    if (key === 'nodes' || key === 'edges' || key === 'groups') continue;
    if (now[key] === undefined) unset.push(key);
    else if (now[key] !== was[key]) set[key] = now[key];
  }
  ops.push({ op: 'document', set, unset });
  const groups = new Map((doc.groups ?? []).map(g => [g.id, g]));
  for (const [i, g] of (next.groups ?? []).entries()) {
    const before = groups.get(g.id);
    if (!before) ops.push({ op: 'add', group: g, at: i });
    else if (before !== g) ops.push({ op: 'replace', group: g });
  }
  const nodes = new Map(doc.nodes.map(n => [n.id, n]));
  for (const n of next.nodes)
    if (nodes.get(n.id) !== n) ops.push({ op: 'replace', node: n });
  return { doc: next, ops };
}
