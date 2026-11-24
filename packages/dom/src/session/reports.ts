// The reports the session raises only while someone listens: a context
// menu asked for by a right click, a key or a long press, and a double
// click on empty canvas that no gesture took. Each is handed to its
// listeners as a plain record for a host to answer.

import type { Id, Point, Rect } from '@drawsmith/core';
import { ancestors, type DiagramStore, lookup } from '@drawsmith/core/edit';
import type { ViewportController } from '@drawsmith/dom';
import type { PointerInput, PressInput, Target } from './gestures';
import type { Picture } from './picture';
import { pressDown, type SelectionChange } from './selection';

/** A request for a context menu, for a host to draw one. */
export interface ContextMenuRequest {
  /** Where to open it on screen, in client pixels. */
  readonly client: Point;
  /** The same point in canvas units. */
  readonly at: Point;
  /** What is under it: for a key, the one selected element, else
   *  nothing. */
  readonly target: Target;
  /** The selection the menu acts on, after the press that asked for it
   *  changed it. */
  readonly selection: readonly Id[];
  /** How it was asked for: a right click, the ContextMenu key or
   *  Shift+F10, or a long press. */
  readonly input: 'pointer' | 'keyboard' | 'touch';
  /** For a key, the selection's box on screen in client pixels, so a
   *  menu can open beside what it acts on instead of over it. Absent for
   *  a pointer, and when nothing drawn is selected. */
  readonly anchor?: Rect;
  /** True when it was asked for from outside the canvas, for an element
   *  named in a list beside it: `client` is a point of that list, and
   *  focus belongs back there when the menu closes. */
  readonly outside?: true;
}

/** An element named outside the canvas that a context menu is asked for,
 *  as a row of an element list is. */
export interface ContextMenuFor {
  /** The element the menu is for. */
  readonly id: Id;
  /** Where to open it on screen, in client pixels. */
  readonly client: Point;
}

/**
 * A double click, or a double tap, on empty canvas or a drawn frame's
 * body, which no gesture took: for a host to answer, as the design
 * system's editor does by placing a node there. Raised only with the
 * select tool, in a diagram whose nodes are placed where they are drawn
 * (not a sequence diagram or a mind map), and only while someone listens.
 */
export interface DoubleClickRequest {
  /** Where it was on screen, in client pixels. */
  readonly client: Point;
  /** The same point in canvas units. */
  readonly at: Point;
  /** The innermost drawn frame whose body it was on; absent on open
   *  canvas. */
  readonly frame?: Id;
  /** A mouse or pen, or a finger. */
  readonly input: 'pointer' | 'touch';
}

/** What the reports need from the session. */
export interface ReportsDeps {
  readonly store: DiagramStore;
  readonly viewport: ViewportController;
  picture(): Picture | null;
  /** Whether the session has been taken down. */
  destroyed(): boolean;
  targetAt(at: Point): Target;
  selectionChange(change: SelectionChange): void;
  /** The part of the canvas on screen, in canvas units. */
  visible(): Rect;
  /** The box round the drawn elements among `ids`, in canvas units. */
  boxOf(ids: readonly Id[]): Rect | null;
  /** Says the session's state changed. */
  notify(): void;
}

/** The context menu and double click reports of one session. */
export interface Reports {
  /** The context menu asked for and not closed yet, or null. */
  menu(): ContextMenuRequest | null;
  /** Whether anyone listens for context menus. */
  wantsMenus(): boolean;
  closeMenu(): void;
  /** Forgets an open menu without saying so, for a load. */
  dropMenu(): void;
  /** A menu at a pointer: what is under it selected first unless it is
   *  selected already, the selection cleared over empty canvas. */
  openMenu(input: PointerInput, source: 'pointer' | 'touch'): boolean;
  /** A menu over the selection, for a key: at the middle of its box, or
   *  of the view when nothing drawn is selected. */
  keyMenu(): boolean;
  /** A menu for an element named outside the canvas: selected alone
   *  first, as an element list selects it, unless it is selected already.
   *  False when nobody listens or the document has no such element. */
  elementMenu(ask: ContextMenuFor): boolean;
  /** Tells whoever listens of a double click on empty canvas that no
   *  gesture took; false, and nothing is told, when nobody listens. */
  askDoubleClick(input: PressInput, source: 'pointer' | 'touch'): boolean;
  onContextMenu(listener: (request: ContextMenuRequest) => void): () => void;
  onDoubleClick(listener: (request: DoubleClickRequest) => void): () => void;
  /** Lets go of every listener and the open menu. */
  destroy(): void;
}

/** Makes the reports of one session. */
export function createReports(deps: ReportsDeps): Reports {
  const { store, viewport } = deps;
  let menu: ContextMenuRequest | null = null;
  const menuListeners = new Set<(request: ContextMenuRequest) => void>();
  const doubleListeners = new Set<(request: DoubleClickRequest) => void>();

  function closeMenu(): void {
    if (!menu) return;
    menu = null;
    deps.notify();
  }

  function raiseMenu(request: ContextMenuRequest): void {
    menu = request;
    deps.notify();
    for (const fn of [...menuListeners]) fn(request);
  }

  /** A menu at a pointer: what is under it selected first unless it is
   *  selected already, the selection cleared over empty canvas. */
  function openMenu(input: PointerInput, source: 'pointer' | 'touch'): boolean {
    if (deps.destroyed() || menuListeners.size === 0 || !deps.picture())
      return false;
    const at = deps.targetAt(input.at);
    // On a frame's body the menu is the frame's, as a click selects it.
    const target: Target =
      at.kind === 'empty' && at.frame !== undefined
        ? {
            kind: 'element',
            hit: { kind: 'group', id: at.frame, part: 'frame' },
          }
        : at;
    const st = store.getState();
    if (target.kind === 'empty') {
      if (st.selection.length > 0 || st.entered !== null)
        store.clearSelection();
    } else {
      const id = 'id' in target ? target.id : target.hit.id;
      deps.selectionChange(
        pressDown(st.doc, st.selection, st.entered, id, false).change
      );
    }
    raiseMenu({
      client: input.client,
      at: input.at,
      target,
      selection: store.getState().selection,
      input: source,
    });
    return true;
  }

  /** A menu over the selection, for a key: at the middle of its box, or
   *  of the view when nothing drawn is selected. */
  function keyMenu(): boolean {
    if (deps.destroyed() || menuListeners.size === 0) return false;
    // A view still gliding (after a walk brought something into view)
    // stops where it is, so the menu placed beside the selection now is
    // not closed by the glide moving the view under it. A fitted view is
    // left fitted.
    if (!viewport.isFitted()) viewport.set(viewport.get());
    const selection = store.getState().selection;
    const box = deps.boxOf(selection);
    const view = deps.visible();
    const at = box
      ? { x: box.x + box.w / 2, y: box.y + box.h / 2 }
      : { x: view.x + view.w / 2, y: view.y + view.h / 2 };
    const only = selection.length === 1 ? selection[0] : undefined;
    const kind =
      only === undefined ? undefined : lookup(store.getState().doc, only)?.kind;
    const target: Target =
      only !== undefined && kind && box
        ? {
            kind: 'element',
            hit: {
              kind,
              id: only,
              part: kind === 'group' ? 'frame' : kind,
            },
          }
        : { kind: 'empty' };
    const corner = box ? viewport.toClient(box.x, box.y) : null;
    const zoom = viewport.get().zoom;
    raiseMenu({
      client: viewport.toClient(at.x, at.y),
      at,
      target,
      selection,
      input: 'keyboard',
      ...(box && corner
        ? {
            anchor: {
              x: corner.x,
              y: corner.y,
              w: box.w * zoom,
              h: box.h * zoom,
            },
          }
        : {}),
    });
    return true;
  }

  /** A menu for an element named outside the canvas (see `Reports`). */
  function elementMenu(ask: ContextMenuFor): boolean {
    if (deps.destroyed() || menuListeners.size === 0) return false;
    const st = store.getState();
    const kind = lookup(st.doc, ask.id)?.kind;
    if (!kind) return false;
    // Alone, inside the group round it, so the menu is this element's
    // and not its group's.
    if (!st.selection.includes(ask.id))
      store.select([ask.id], { entered: ancestors(st.doc, ask.id)[0] ?? null });
    raiseMenu({
      client: ask.client,
      at: viewport.toCanvas(ask.client.x, ask.client.y),
      target: {
        kind: 'element',
        hit: { kind, id: ask.id, part: kind === 'group' ? 'frame' : kind },
      },
      selection: store.getState().selection,
      input: 'pointer',
      outside: true,
    });
    return true;
  }

  /** Tells whoever listens of a double click on empty canvas that no
   *  gesture took; false, and nothing is told, when nobody listens. */
  function askDoubleClick(
    input: PressInput,
    source: 'pointer' | 'touch'
  ): boolean {
    const t = input.target;
    if (doubleListeners.size === 0 || t.kind !== 'empty') return false;
    if (input.tool !== 'select' || !deps.picture()?.editable) return false;
    const request: DoubleClickRequest = {
      client: input.client,
      at: input.at,
      ...(t.frame === undefined ? {} : { frame: t.frame }),
      input: source,
    };
    for (const fn of [...doubleListeners]) fn(request);
    return true;
  }

  return {
    menu: () => menu,
    wantsMenus: () => menuListeners.size > 0,
    closeMenu,
    dropMenu() {
      menu = null;
    },
    openMenu,
    keyMenu,
    elementMenu,
    askDoubleClick,
    onContextMenu(listener) {
      menuListeners.add(listener);
      return () => {
        menuListeners.delete(listener);
      };
    },
    onDoubleClick(listener) {
      doubleListeners.add(listener);
      return () => {
        doubleListeners.delete(listener);
      };
    },
    destroy() {
      menu = null;
      menuListeners.clear();
      doubleListeners.clear();
    },
  };
}
