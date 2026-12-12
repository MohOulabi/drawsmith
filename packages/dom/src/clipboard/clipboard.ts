// The editor's clipboard: copy, cut and paste of the selection, through the
// browser's own clipboard events on the element. Those arrive when the
// element has focus and the user presses the usual keys or uses the Edit
// menu, so no key handling and no clipboard permission is needed.
// Shift+Mod+V pastes in place: the key is seen going down just before the
// browser's paste event, which carries no keys of its own, and that paste
// lands at the copied elements' own places, without the offset.
//
// Pasted text is untrusted: it only ever goes through `coerceDoc` (inside
// `readElements`), a kind's own `read` (through `readKindText`),
// `loadMermaid`, `loadPlantUML` or `fromDrawio`, and never into the page.
//
// The store's `onImport` is asked about what a paste brings once it is
// read, and its `onExport` about what a copy or a cut writes.

import {
  coerceDoc,
  type DiagramDoc,
  type Point,
  type Rect,
  readKindText,
} from '@drawsmith/core';
import {
  contextFor,
  type DiagramStore,
  deleteElements,
  type Elements,
  paste,
  policyRefusal,
} from '@drawsmith/core/edit';
import { DEFAULT_LABELS } from '../labels';
import { admitImport } from './admit';
import {
  CLIPBOARD_TYPE,
  elementsOf,
  leavingFragment,
  MAX_PASTE_CHARS,
  placedBounds,
  placeFragment,
  readElements,
  seatedOnLanding,
} from './fragment';
import { addBeside, addedCounts } from './insert';
import { type LayoutContext, mermaidKind } from './mermaid';

/** How long after Shift+Mod+V goes down its paste event may come and
 *  still be in place, in milliseconds: browsers fire it at once. */
const IN_PLACE_MS = 1000;

/** What only an editing session knows. Everything is optional: without a
 *  session, pastes land stepped away from where they were copied. */
export interface ClipboardContext extends LayoutContext {
  /** A client point (as on a pointer event) in canvas units. Without it a
   *  paste never lands at the pointer. */
  toCanvas?(clientX: number, clientY: number): Point;
  /** The part of the canvas in view, in canvas units. A paste is kept
   *  inside it. */
  visibleRect?(): Rect;
  /** Told what each copy, cut and paste did. */
  onResult?(result: ClipboardResult): void;
}

/** Something worth telling about a paste: a Mermaid import warning, or a
 *  repair `coerceDoc` made. */
export interface ClipboardWarning {
  readonly code: string;
  /** `warning` when something is lost or guessed; `info` when nothing
   *  drawn changes. The reader's own severity. */
  readonly severity: 'warning' | 'info';
  readonly message: string;
}

/** What one copy, cut or paste did, for a host to say so. */
export interface ClipboardResult {
  readonly operation: 'copy' | 'cut' | 'paste';
  /** `ok`; `unsupported`, a Mermaid type that cannot be drawn yet;
   *  `too-large`, text over `MAX_PASTE_CHARS`; `error`, the import or its
   *  layout gave nothing; `refused`, the store's `onImport` or `onExport`
   *  said no, or its `canChange` refused the paste or the cut (which then
   *  writes nothing). Nothing changed unless it is `ok`. */
  readonly status: 'ok' | 'unsupported' | 'too-large' | 'error' | 'refused';
  /** What the clipboard held: our own form, a document or fragment as JSON
   *  text, Mermaid, a draw.io diagram, PlantUML, text a kind given read
   *  (`kind`), or something else. */
  readonly format:
    | 'drawsmith'
    | 'json'
    | 'mermaid'
    | 'drawio'
    | 'plantuml'
    | 'kind'
    | 'other';
  /** Elements copied, removed by a cut, or added by a paste. */
  readonly nodes: number;
  readonly edges: number;
  /** Groups that are not drawn, and drawn frames. */
  readonly groups: number;
  readonly frames: number;
  readonly warnings: readonly ClipboardWarning[];
  /** For `unsupported` the Mermaid keyword or the PlantUML type; for
   *  `error`, why. */
  readonly detail?: string | undefined;
  /** What it did in words, from the editor's labels: `2 nodes pasted.` */
  readonly message: string;
}

type Source = ClipboardResult['format'];

/** The start of a draw.io diagram as draw.io puts it on the clipboard: a
 *  file, a page, or a page URI-encoded. Decided while the event is being
 *  dispatched, before the reader is loaded. */
const DRAWIO =
  /^\s*(<\?xml[^>]*>\s*)?(<mxfile[\s>]|<mxGraphModel[\s>/]|<diagram[\s>]|%3C(mxfile|mxGraphModel)(%20|%3E))/i;

/** A line that starts a PlantUML diagram (`@startuml`, `@startmindmap`),
 *  anywhere in the text, as a chat reply holds it. Decided while the
 *  event is being dispatched, before the reader is loaded. */
const PLANTUML = /^[ \t]*@start[a-z]+\b/im;

/** How many of each kind a result reports. */
interface Counted {
  readonly nodes: number;
  readonly edges: number;
  readonly groups: number;
  readonly frames: number;
}

/** The lengths of a fragment's lists, frames apart from groups. */
function sizes(e: Elements): Counted {
  const groups = e.groups ?? [];
  const plain = groups.filter(g => g.frame === false).length;
  return {
    nodes: e.nodes.length,
    edges: e.edges.length,
    groups: plain,
    frames: groups.length - plain,
  };
}

function result(
  operation: ClipboardResult['operation'],
  status: ClipboardResult['status'],
  source: Source,
  counted?: Counted,
  warnings: readonly ClipboardWarning[] = [],
  detail?: string
): Omit<ClipboardResult, 'message'> {
  return {
    operation,
    status,
    format: source,
    nodes: counted?.nodes ?? 0,
    edges: counted?.edges ?? 0,
    groups: counted?.groups ?? 0,
    frames: counted?.frames ?? 0,
    warnings,
    detail,
  };
}

/**
 * Gives `element` the clipboard of the document in `store`: copy and cut
 * write the selection, and paste adds what the clipboard holds (our own
 * form, a Drawsmith document or fragment as JSON text, text a kind in the
 * store reads, a draw.io diagram, PlantUML, or Mermaid text) as one undo
 * step and selects it. A paste of anything else is left alone, and
 * an event's default is prevented only when it was handled. Returns a
 * function that removes every listener.
 */
export function attachClipboard(
  element: HTMLElement | SVGElement,
  store: DiagramStore,
  context: ClipboardContext = {}
): () => void {
  /** The text of the last copy made here and its elements as they were,
   *  trusted, so a selected edge whose ends were not copied can still run
   *  between the same nodes when pasted into this document. */
  let copied: { text: string; elements: Elements } | null = null;
  /** The last text pasted, how many times in a row, and at which point. */
  let last: { text: string; times: number; at: Point | null } | null = null;
  let pointer: [number, number] | null = null;
  /** When Shift+Mod+V last went down: the paste that follows it at once
   *  is in place. */
  let inPlaceAt = Number.NEGATIVE_INFINITY;
  let detached = false;

  const report = (r: Omit<ClipboardResult, 'message'>) =>
    detached ||
    context.onResult?.({
      ...r,
      message: (context.labels?.() ?? DEFAULT_LABELS).clipboard(r),
    });
  const view = () => context.visibleRect?.() ?? null;

  /** Whether the store's policy lets a person do `command` with no
   *  arguments now: a cut that cannot delete, and a paste into a read-only
   *  editor, change nothing and leave the event alone. */
  function allowed(command: typeof deleteElements | typeof paste): boolean {
    const s = store.getState();
    const ctx = contextFor(s.doc, {
      selection: s.selection,
      policy: s.policy,
      kinds: s.kinds,
    });
    return policyRefusal(ctx, command, {}) === null;
  }

  function write(event: ClipboardEvent, operation: 'copy' | 'cut'): void {
    if (operation === 'cut' && !allowed(deleteElements)) return;
    const data = event.clipboardData;
    const { doc, selection, policy, kinds } = store.getState();
    const fragment = leavingFragment(doc, selection, policy, kinds);
    if (!data || fragment === null) return;
    if (!fragment) {
      report(result(operation, 'refused', 'drawsmith'));
      return;
    }
    let counted: Counted = sizes(fragment);
    if (operation === 'cut') {
      // A cut whose delete the store's `canChange` refuses writes nothing.
      const out = store.run(deleteElements, {});
      if (out.ok && out.refusal) {
        event.preventDefault();
        report(result(operation, 'refused', 'drawsmith'));
        return;
      }
      counted = addedCounts(doc, store.getState().doc);
    }
    const text = JSON.stringify(fragment);
    data.setData(CLIPBOARD_TYPE, text);
    data.setData('text/plain', text);
    event.preventDefault();
    copied = { text, elements: fragment };
    last = null;
    report(result(operation, 'ok', 'drawsmith', counted));
  }

  function add(
    given: Elements,
    offset: Point,
    source: Source,
    warnings: readonly ClipboardWarning[]
  ): void {
    // The lists are read, never changed.
    const coming = { version: 1, ...given } as DiagramDoc;
    const doc = admitImport(store.getState().policy, {
      doc: coming,
      format: source === 'json' ? 'json' : 'drawsmith',
      warnings,
    });
    if (!doc) {
      report(result('paste', 'refused', source));
      return;
    }
    const elements = doc === coming ? given : elementsOf(doc, given);
    const before = store.getState().doc;
    const out = store.run(paste, { elements, offset, keepIds: true });
    if (out.ok && out.refusal) {
      report(result('paste', 'refused', source));
      return;
    }
    report(
      result(
        'paste',
        'ok',
        source,
        addedCounts(store.getState().doc, before),
        warnings
      )
    );
  }

  /** Lays out a document whose nodes are not all placed, then adds it
   *  beside the diagram. */
  async function beside(
    doc: DiagramDoc,
    source: Source,
    warnings: readonly ClipboardWarning[]
  ): Promise<void> {
    const out = await addBeside(
      store,
      doc,
      { ...context, live: () => !detached },
      { format: source === 'other' ? 'drawsmith' : source, warnings }
    );
    if (!out) return;
    report(
      out.status === 'ok'
        ? result('paste', 'ok', source, out, warnings)
        : out.message === 'refused'
          ? result('paste', 'refused', source)
          : result('paste', 'error', source, undefined, [], out.message)
    );
  }

  function later(work: Promise<void>, source: Source): void {
    work.catch(error =>
      report(result('paste', 'error', source, undefined, [], String(error)))
    );
  }

  function onPaste(event: ClipboardEvent): void {
    if (!allowed(paste)) return;
    const data = event.clipboardData;
    const own = data?.getData(CLIPBOARD_TYPE) ?? '';
    const plain = data?.getData('text/plain') ?? '';
    if (own.length > MAX_PASTE_CHARS || plain.length > MAX_PASTE_CHARS) {
      report(result('paste', 'too-large', 'other'));
      return;
    }
    for (const [text, source] of [
      [own, 'drawsmith'],
      [plain, 'json'],
    ] as const) {
      const trusted = text && copied?.text === text ? copied.elements : null;
      const read = trusted || !text ? null : readElements(text);
      const elements = trusted ?? read?.elements;
      if (!elements) continue;
      event.preventDefault();
      const notes = read?.notes ?? [];
      const st = store.getState();
      if (
        elements.nodes.some(n => n.x === undefined || n.y === undefined) &&
        !seatedOnLanding(st.doc, elements, st)
      ) {
        // Laid out on their own, so references to what was not copied go.
        later(
          beside(coerceDoc({ version: 1, ...elements }).doc, source, notes),
          source
        );
        return;
      }
      if (performance.now() - inPlaceAt < IN_PLACE_MS) {
        // In place: where the copied elements were.
        inPlaceAt = Number.NEGATIVE_INFINITY;
        last = null;
        add(elements, { x: 0, y: 0 }, source, notes);
        return;
      }
      const at = pointer && context.toCanvas?.(...pointer);
      const same = last?.text === text ? last : null;
      // At the pointer, a paste that has not moved steps away from the last;
      // elsewhere every paste of the same copy steps further.
      const steps = at
        ? same?.at?.x === at.x && same.at.y === at.y
          ? same.times
          : 0
        : (same && !same.at ? same.times : 0) + 1;
      last = { text, times: (same?.times ?? 0) + 1, at: at || null };
      const box = placedBounds(elements);
      add(
        elements,
        box ? placeFragment(box, { at, steps, view: view() }) : { x: 0, y: 0 },
        source,
        notes
      );
      return;
    }
    // A kind's own text, before every reader of ours that is not JSON.
    const kindText = readKindText(plain, store.getState().kinds);
    if (kindText) {
      event.preventDefault();
      later(beside(kindText.doc, 'kind', kindText.warnings), 'kind');
      return;
    }
    if (DRAWIO.test(plain)) {
      event.preventDefault();
      later(pasteDrawio(plain), 'drawio');
      return;
    }
    if (PLANTUML.test(plain)) {
      event.preventDefault();
      later(pastePlantUML(plain), 'plantuml');
      return;
    }
    const kind = mermaidKind(plain);
    if (typeof kind === 'string')
      report(result('paste', 'unsupported', 'mermaid', undefined, [], kind));
    if (kind !== true) return;
    event.preventDefault();
    later(pasteMermaid(plain), 'mermaid');
  }

  /** Reads pasted Mermaid, loading the reader for its type, and adds it
   *  beside the diagram. */
  async function pasteMermaid(text: string): Promise<void> {
    const mermaid = await import('@drawsmith/core/mermaid/load');
    const read = await mermaid.loadMermaid(text);
    if (read.status === 'ok') return beside(read.doc, 'mermaid', read.warnings);
    report(
      read.status === 'unsupported'
        ? result('paste', 'unsupported', 'mermaid', undefined, [], read.keyword)
        : result(
            'paste',
            'error',
            'mermaid',
            undefined,
            [],
            (context.labels?.() ?? DEFAULT_LABELS).pasteNoDiagram
          )
    );
  }

  /** Reads pasted PlantUML, loading the reader for its type only now, and
   *  adds it beside the diagram. */
  async function pastePlantUML(text: string): Promise<void> {
    const { loadPlantUML } = await import('@drawsmith/core/plantuml/load');
    const read = await loadPlantUML(text);
    if (read.status === 'ok')
      return beside(read.doc, 'plantuml', read.warnings);
    report(
      read.status === 'unsupported'
        ? result('paste', 'unsupported', 'plantuml', undefined, [], read.type)
        : result(
            'paste',
            'error',
            'plantuml',
            undefined,
            [],
            (context.labels?.() ?? DEFAULT_LABELS).pasteNoDiagram
          )
    );
  }

  /** Reads a pasted draw.io diagram, loading the reader only now, and adds
   *  it beside the diagram where it was placed. */
  async function pasteDrawio(text: string): Promise<void> {
    const { fromDrawio } = await import('@drawsmith/core/drawio');
    const read = await fromDrawio(text);
    if (read.status === 'ok' && read.doc.nodes.length > 0)
      return beside(read.doc, 'drawio', read.warnings);
    report(
      result(
        'paste',
        'error',
        'drawio',
        undefined,
        [],
        (context.labels?.() ?? DEFAULT_LABELS).pasteNoDiagram
      )
    );
  }

  const listeners: [string, (event: Event) => void][] = [
    ['copy', e => write(e as ClipboardEvent, 'copy')],
    ['cut', e => write(e as ClipboardEvent, 'cut')],
    ['paste', e => onPaste(e as ClipboardEvent)],
    [
      'keydown',
      e => {
        const k = e as KeyboardEvent;
        inPlaceAt =
          k.shiftKey &&
          (k.metaKey || k.ctrlKey) &&
          !k.altKey &&
          (k.code === 'KeyV' || k.key.toLowerCase() === 'v')
            ? performance.now()
            : Number.NEGATIVE_INFINITY;
      },
    ],
    [
      'pointermove',
      e => {
        pointer = [(e as PointerEvent).clientX, (e as PointerEvent).clientY];
      },
    ],
    [
      'pointerleave',
      () => {
        pointer = null;
      },
    ],
  ];
  for (const [type, fn] of listeners) element.addEventListener(type, fn);
  return () => {
    detached = true;
    for (const [type, fn] of listeners) element.removeEventListener(type, fn);
  };
}
