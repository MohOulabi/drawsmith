// A whole document brought into the editor, as an import does: added beside
// the diagram, laid out on its own the way pasted Mermaid is, or put in the
// diagram's place. Each is one undo step.

import type { DiagramDoc, Point, Rect } from '@drawsmith/core';
import {
  type ApplyResult,
  type DiagramStore,
  type ImportEvent,
  type Op,
  paste,
  type StepOptions,
} from '@drawsmith/core/edit';
import { asEdited } from '../session/as-region';
import { admitImport } from './admit';
import { placeBeside } from './fragment';
import { type LayoutContext, layOut } from './mermaid';

/** What bringing a document in needs: what layout needs, and the part of
 *  the canvas in view, which places it when the diagram is empty. */
export interface InsertContext extends LayoutContext {
  visibleRect?(): Rect;
  /** Whether the work is still wanted once layout is done; when it says
   *  no, nothing is added. Absent: always. */
  live?(): boolean;
}

/** What bringing a document in did. */
export type InsertResult =
  | {
      readonly status: 'ok';
      /** Elements added: groups that are not drawn, and drawn frames,
       *  apart. */
      readonly nodes: number;
      readonly edges: number;
      readonly groups: number;
      readonly frames: number;
    }
  | {
      /** Layout gave nothing, the store refused the change, or the
       *  store's `onImport` refused the document; nothing changed. */
      readonly status: 'error';
      /** Why, in words, or `refused` when `onImport` said no (and
       *  `read-only` from `replaceDoc` in a read-only editor). */
      readonly message: string;
    };

/** What an import says of the document it brings in, for the host's
 *  `onImport` (`ImportEvent`): what it was read from and what the reader
 *  said. Absent: `drawsmith`, with nothing said. */
export type ImportFrom = Partial<Pick<ImportEvent, 'format' | 'warnings'>>;

/** The document the store's `onImport` lets in for `doc`, or false. */
function admitted(
  store: DiagramStore,
  doc: DiagramDoc,
  from: ImportFrom
): DiagramDoc | false {
  return admitImport(store.getState().policy, {
    doc,
    format: from.format ?? 'drawsmith',
    warnings: from.warnings ?? [],
  });
}

/** What a refused import answers. */
const REFUSED: InsertResult = { status: 'error', message: 'refused' };

/** Elements of `after` whose ids `before` does not have, by kind. */
export function addedCounts(
  after: DiagramDoc,
  before: DiagramDoc
): { nodes: number; edges: number; groups: number; frames: number } {
  const ids = new Set(
    [...before.nodes, ...before.edges, ...(before.groups ?? [])].map(e => e.id)
  );
  const count = (list: readonly { id: string }[] = []) =>
    list.filter(e => !ids.has(e.id)).length;
  const groups = (after.groups ?? []).filter(g => !ids.has(g.id));
  const plain = groups.filter(g => g.frame === false).length;
  return {
    nodes: count(after.nodes),
    edges: count(after.edges),
    groups: plain,
    frames: groups.length - plain,
  };
}

/**
 * Lays `doc` out on its own (keeping any positions it has) and adds it
 * beside the diagram in `store`, a mind map or a sequence diagram as one
 * region (`asRegion`) whose message indices count past the diagram's, 80 units to the right with tops level
 * (left in a right-to-left diagram), as one undo step that selects what it
 * added. Ids are kept where the diagram does not use them. Resolves to
 * null when `context.live` says the work is no longer wanted once layout
 * is done, and when the store's policy is read-only, which nothing a person
 * does changes. `options.step` names the undo step; absent, it is named as
 * the paste it is ("Pasted 4 elements"). `options.at`, a point on the
 * canvas, puts the top left of what is added there instead, as a drop
 * does. The store's `onImport` is asked first, told `options.format` and
 * `options.warnings`, and a refusal resolves to an error whose message
 * is `refused`, with nothing changed.
 */
export async function addBeside(
  store: DiagramStore,
  doc: DiagramDoc,
  context: InsertContext = {},
  options: StepOptions & { readonly at?: Point } & ImportFrom = {}
): Promise<InsertResult | null> {
  if (readOnly(store)) return null;
  const given = admitted(store, doc, options);
  if (!given) return REFUSED;
  doc = given;
  // A mind map or a sequence diagram arrives as one region, so it goes
  // beside anything and the canvas round it stays free.
  const laid = await layOut(asEdited(doc, store.getState()).doc, context);
  if (context.live && !context.live()) return null;
  if (readOnly(store)) return null;
  if (typeof laid === 'string') return { status: 'error', message: laid };
  const before = store.getState().doc;
  const { nodes, edges, groups = [], icons } = laid.doc;
  const offset = options.at
    ? {
        x: Math.round(options.at.x - laid.box.x),
        y: Math.round(options.at.y - laid.box.y),
      }
    : placeBeside(
        laid.box,
        await laid.extent(before),
        before.direction,
        context.visibleRect?.() ?? null
      );
  const out = store.run(
    paste,
    {
      elements: { nodes, edges, groups, ...(icons ? { icons } : {}) },
      offset,
      keepIds: true,
    },
    options.step ? { step: options.step } : {}
  );
  if (!out.ok) return { status: 'error', message: refusal(out) };
  // The store's `canChange` said no.
  if (out.refusal) return REFUSED;
  return { status: 'ok', ...addedCounts(store.getState().doc, before) };
}

/** What a read-only editor answers an import. */
const READ_ONLY: InsertResult = { status: 'error', message: 'read-only' };

/** Whether nothing a person does may change the store's document. */
function readOnly(store: DiagramStore): boolean {
  return store.getState().policy.readOnly === true;
}

/** Why the store refused a batch, in words. */
function refusal(out: ApplyResult): string {
  if (out.ok) return '';
  return out.reason === 'refused' ? out.issue.message : out.reason;
}

/** The document's own fields an import carries over. */
const DOC_FIELDS = [
  'kind',
  'notation',
  'direction',
  'layout',
  'oneSided',
  'background',
  'icons',
  'meta',
];

/**
 * Puts `doc` in place of the diagram in `store` as one undo step, so Undo
 * brings the old diagram back: everything is removed, the document's own
 * fields (kind, notation, direction, layout, oneSided, background, icons,
 * meta) are taken from `doc`,
 * and its elements are added with their ids. A mind map or a sequence
 * diagram is made one region (`asRegion`) first, as `addBeside` makes it,
 * and a document whose nodes are not all placed is laid out first. While the store's policy is read-only it
 * changes nothing and resolves to an error whose message is `read-only`.
 * `options.step` names the undo step; absent, it is named as the paste
 * that adds the elements. The store's `onImport` is asked first, as by
 * `addBeside`.
 */
export async function replaceDoc(
  store: DiagramStore,
  doc: DiagramDoc,
  context: InsertContext = {},
  options: StepOptions & ImportFrom = {}
): Promise<InsertResult> {
  if (readOnly(store)) return READ_ONLY;
  const given = admitted(store, doc, options);
  if (!given) return REFUSED;
  // A mind map or a sequence diagram arrives as one region, as the editor
  // would make it, so its members are never given places of their own.
  let next = asEdited(given, store.getState()).doc;
  if (next.nodes.some(n => n.x === undefined || n.y === undefined)) {
    const laid = await layOut(next, context);
    if (typeof laid === 'string') return { status: 'error', message: laid };
    next = laid.doc;
  }
  if (readOnly(store)) return READ_ONLY;
  let failed = '';
  store.transact(
    () => {
      const has = (id: string) => {
        const d = store.getState().doc;
        return [d.nodes, d.edges, d.groups ?? []].some(list =>
          list.some(e => e.id === id)
        );
      };
      const now = store.getState().doc;
      // One at a time, since removing a node takes its edges and the nodes
      // pinned to it.
      for (const el of [...now.edges, ...now.nodes, ...(now.groups ?? [])])
        if (has(el.id)) store.apply([{ op: 'remove', id: el.id }]);
      const was = now as unknown as Record<string, unknown>;
      const given = next as unknown as Record<string, unknown>;
      const set: Record<string, unknown> = {};
      const unset: string[] = [];
      for (const key of DOC_FIELDS)
        if (given[key] !== undefined) set[key] = given[key];
        else if (was[key] !== undefined) unset.push(key);
      if (Object.keys(set).length + unset.length > 0) {
        const op: Op = { op: 'document', set, unset };
        store.apply([op]);
      }
      const { nodes, edges, groups = [] } = next;
      // A document put in the diagram's place is never refused by the
      // store's `canChange`, as a load is not.
      const out = store.run(
        paste,
        {
          elements: { nodes, edges, groups },
          offset: { x: 0, y: 0 },
          keepIds: true,
        },
        { ignorePolicy: true }
      );
      if (!out.ok) failed = refusal(out);
      store.clearSelection();
    },
    options.step ? { step: options.step } : {}
  );
  if (failed) return { status: 'error', message: failed };
  const after = store.getState().doc;
  return {
    status: 'ok',
    nodes: after.nodes.length,
    edges: after.edges.length,
    groups: (after.groups ?? []).filter(g => g.frame === false).length,
    frames: (after.groups ?? []).filter(g => g.frame !== false).length,
  };
}
