'use client';

/* The pages of a file in the ready-made editor: one store per page, the
   strip of tabs, links between pages, and the file written back. Loaded
   only by a shell given a file, so a shell given a document never loads
   it, nor `@drawsmith/core/file`. */

import type { DiagramDoc } from '@drawsmith/core';
import { createDiagramStore, type DiagramStore } from '@drawsmith/core/edit';
import {
  addPage,
  coerceFile,
  type DiagramFile,
  type DiagramPage,
  duplicatePage,
  FILE_LIMITS,
  movePage,
  pageLink,
  readPageLink,
  removePage,
  renamePage,
  setPageDoc,
} from '@drawsmith/core/file';
import { useAbilities, useEditorSession } from '@drawsmith/react/edit';
import * as React from 'react';
import type { EditorShellProps } from '@/components/editor/editor-shell';
import { useEditorLabels } from '@/components/editor/labels';
import { type DeletedPage, PageStrip } from '@/components/editor/page-strip';
import {
  type EditorPages,
  PagesContext,
  type PagesFrame,
  PagesFrameContext,
} from '@/components/editor/pages';

/** What the file part is given: the shell's props, and the shell's own
 *  body, drawn round the store of the page shown. */
export interface FilePagesProps {
  props: EditorShellProps;
  Shell: (props: EditorShellProps) => React.JSX.Element;
}

/** The camera of a page, kept while another is shown. */
interface View {
  x: number;
  y: number;
  zoom: number;
}

/** A page deleted, with its store, kept while its Undo is offered. */
interface Held extends DeletedPage {
  readonly page: DiagramPage;
  readonly at: number;
  readonly store: DiagramStore;
}

/** The element a link asked to select on the page it shows. */
const ELEMENT_RE = /[#&]element=([^&]+)/;

/** The element a page link names after the page, if any. */
export function linkedElement(href: string): string | undefined {
  const found = ELEMENT_RE.exec(href)?.[1];
  if (found === undefined) return undefined;
  try {
    return decodeURIComponent(found);
  } catch {
    return found;
  }
}

/** Whether two documents say the same, as JSON. */
function sameDoc(a: DiagramDoc, b: DiagramDoc): boolean {
  return a === b || JSON.stringify(a) === JSON.stringify(b);
}

/**
 * The shell for a file: keeps a store per page, made when the page is
 * first shown, so each page has its own history, selection and camera;
 * shows the strip; follows page links; and reports the file through
 * `onFileChange` once a step ends, never once per frame of a drag.
 */
export default function FilePages({
  props,
  Shell,
}: FilePagesProps): React.JSX.Element {
  const controlled = props.file !== undefined;
  const [opened] = React.useState(() =>
    coerceFile(controlled ? props.file : props.defaultFile)
  );
  const fileRef = React.useRef<DiagramFile>(opened.file);
  const [file, setFileState] = React.useState(opened.file);
  const [plain, setPlain] = React.useState(opened.from === 'document');
  const [current, setCurrent] = React.useState(
    () => (opened.file.pages[0] as DiagramPage).id
  );
  const currentRef = React.useRef(current);
  currentRef.current = current;
  const stores = React.useRef(new Map<string, DiagramStore>());
  const offs = React.useRef(new Map<DiagramStore, () => void>());
  const views = React.useRef(new Map<string, View>());
  const pending = React.useRef<{ page: string; element?: string } | null>(null);
  const [held, setHeld] = React.useState<Held | null>(null);
  const [said, setSaid] = React.useState('');
  // Asks the view part to reach the element a link names on the page
  // already shown.
  const [tick, setTick] = React.useState(0);
  const reported = React.useRef<DiagramFile | null>(null);
  const handlers = React.useRef(props);
  handlers.current = props;

  /** Puts `next` in place and, when `tell`, gives it to the host. */
  const setFile = React.useCallback((next: DiagramFile, tell = true) => {
    if (next === fileRef.current) return;
    fileRef.current = next;
    setFileState(next);
    if (next.pages.length !== 1) setPlain(false);
    if (tell) {
      reported.current = next;
      handlers.current.onFileChange?.(next);
    }
  }, []);

  /** The store of a page, made the first time it is asked for, and
   *  listened to: its document goes back into the file once a step ends. */
  // biome-ignore lint/correctness/useExhaustiveDependencies: listen reads only refs
  const storeOf = React.useCallback((page: DiagramPage): DiagramStore => {
    const had = stores.current.get(page.id);
    if (had) return had;
    const { historyLimit, idFactory } = handlers.current;
    const store = createDiagramStore({
      doc: page.doc,
      ...(historyLimit === undefined ? {} : { historyLimit }),
      ...(idFactory === undefined ? {} : { idFactory }),
    });
    stores.current.set(page.id, store);
    pageOfStore.set(store, page.id);
    listen(page.id, store);
    return store;
  }, []);

  /** Writes a store's document into its page when a step ends: a change
   *  a person or a command made is told to the host, while the places
   *  the canvas writes for a document opened with none are kept quietly,
   *  as a host saving a document skips them. */
  const listen = (id: string, store: DiagramStore) => {
    let changed = false;
    let written = store.getState().doc;
    const offChange = store.onChange(event => {
      if (event.source !== 'layout') changed = true;
    });
    const offState = store.subscribe(() => {
      const state = store.getState();
      if (state.gesture || state.doc === written) return;
      written = state.doc;
      const tell = changed;
      changed = false;
      setFile(setPageDoc(fileRef.current, id, state.doc), tell);
    });
    offs.current.set(store, () => {
      offChange();
      offState();
    });
  };

  const forget = (id: string) => {
    const store = stores.current.get(id);
    if (!store) return;
    offs.current.get(store)?.();
    offs.current.delete(store);
    stores.current.delete(id);
    views.current.delete(id);
  };

  // A file the host passes back: the one reported is the host keeping
  // it and changes nothing; any other is read, each page whose document
  // differs loaded into its store, and a page gone forgotten.
  const given = props.file;
  const synced = React.useRef<unknown>(given);
  // biome-ignore lint/correctness/useExhaustiveDependencies: forget reads only refs
  React.useLayoutEffect(() => {
    if (!controlled || given === synced.current) return;
    synced.current = given;
    if (given === reported.current || given === fileRef.current) return;
    const { file: next, from } = coerceFile(given);
    for (const id of [...stores.current.keys()])
      if (!next.pages.some(p => p.id === id)) forget(id);
    for (const page of next.pages) {
      const store = stores.current.get(page.id);
      if (store && !sameDoc(store.getState().doc, page.doc))
        store.load(page.doc);
    }
    fileRef.current = next;
    setFileState(next);
    setPlain(from === 'document');
    if (!next.pages.some(p => p.id === currentRef.current))
      setCurrent((next.pages[0] as DiagramPage).id);
  }, [given, controlled]);

  const words = useEditorLabels();
  const nameOf = React.useCallback(
    (page: DiagramPage) => {
      if (page.name) return page.name;
      const at = fileRef.current.pages.findIndex(p => p.id === page.id);
      return words.pageName(at < 0 ? 1 : at + 1);
    },
    [words]
  );

  const page =
    file.pages.find(p => p.id === current) ?? (file.pages[0] as DiagramPage);
  const store = storeOf(page);

  /** Shows a page, keeping the camera of the one left. */
  const show = React.useCallback(
    (id: string, element?: string) => {
      const pages = fileRef.current.pages;
      const at = pages.findIndex(p => p.id === id);
      const next = pages[at];
      if (!next) return;
      pending.current = { page: id, ...(element ? { element } : {}) };
      if (id === currentRef.current) {
        // The same page: only the element, which the view part reaches.
        setTick(t => t + 1);
        return;
      }
      setCurrent(id);
      setSaid(words.pageShown(nameOf(next), at + 1, pages.length));
    },
    [words, nameOf]
  );
  const follow = React.useCallback(
    (href: string) => {
      const id = readPageLink(href);
      if (id === undefined || !fileRef.current.pages.some(p => p.id === id))
        return false;
      show(id, linkedElement(href));
      return true;
    },
    [show]
  );

  const added = (next: DiagramFile, before: DiagramFile): string | null =>
    next.pages.find(p => !before.pages.some(q => q.id === p.id))?.id ?? null;

  // biome-ignore lint/correctness/useExhaustiveDependencies: added and forget read only refs
  const actions = React.useMemo(() => {
    const at = () =>
      fileRef.current.pages.findIndex(p => p.id === currentRef.current);
    const showNew = (next: DiagramFile, before: DiagramFile) => {
      const id = added(next, before);
      setFile(next);
      if (id) {
        const made = next.pages.find(p => p.id === id) as DiagramPage;
        setCurrent(id);
        setSaid(words.pageAdded(nameOf(made)));
      }
    };
    return {
      add(doc?: DiagramDoc, name?: string) {
        const before = fileRef.current;
        showNew(
          addPage(
            before,
            {
              ...(doc ? { doc } : {}),
              ...(name ? { name } : {}),
            },
            at() + 1
          ),
          before
        );
      },
      addPages(pages: readonly DiagramPage[]) {
        const before = fileRef.current;
        let next = before;
        let place = at() + 1;
        for (const p of pages) {
          next = addPage(
            next,
            { id: p.id, ...(p.name ? { name: p.name } : {}), doc: p.doc },
            place++
          );
        }
        showNew(next, before);
      },
      open(given: DiagramFile) {
        for (const id of [...stores.current.keys()]) forget(id);
        const first = given.pages[0] as DiagramPage;
        setFile(given);
        setPlain(false);
        setCurrent(first.id);
        setSaid(words.pageShown(nameOf(first), 1, given.pages.length));
      },
      rename(id: string, name: string) {
        const next = renamePage(fileRef.current, id, name);
        if (next === fileRef.current) return;
        setFile(next);
        const p = next.pages.find(q => q.id === id) as DiagramPage;
        setSaid(words.pageRenamed(nameOf(p)));
      },
      duplicate(id: string) {
        // The page's latest document, with no history of its own.
        const before = fileRef.current;
        showNew(duplicatePage(before, id), before);
      },
      move(id: string, to: number) {
        const next = movePage(fileRef.current, id, to);
        if (next === fileRef.current) return;
        setFile(next);
        const place = next.pages.findIndex(p => p.id === id);
        setSaid(
          words.pageMoved(
            nameOf(next.pages[place] as DiagramPage),
            place + 1,
            next.pages.length
          )
        );
      },
      remove(id: string) {
        const before = fileRef.current;
        const place = before.pages.findIndex(p => p.id === id);
        const gone = before.pages[place];
        const next = removePage(before, id);
        if (!gone || next === before) return;
        const name = nameOf(gone);
        // The store is kept with the page while its Undo is offered.
        const kept = stores.current.get(id);
        stores.current.delete(id);
        setHeld(was => {
          if (was) offs.current.get(was.store)?.();
          return {
            name,
            page: gone,
            at: place,
            store: kept ?? createDiagramStore({ doc: gone.doc }),
          };
        });
        setFile(next);
        if (id === currentRef.current) {
          const near = next.pages[Math.min(place, next.pages.length - 1)];
          if (near) setCurrent(near.id);
        }
        setSaid(words.pageDeleted(name));
      },
    };
  }, [setFile, words, nameOf]);

  const undoDelete = () => {
    if (!held) return;
    const before = fileRef.current;
    const doc = held.store.getState().doc;
    const next = addPage(
      before,
      {
        id: held.page.id,
        ...(held.page.name ? { name: held.page.name } : {}),
        doc,
      },
      held.at
    );
    const back = next.pages.find(p => !before.pages.some(q => q.id === p.id));
    if (back) {
      stores.current.set(back.id, held.store);
      pageOfStore.set(held.store, back.id);
      if (back.id !== held.page.id) {
        offs.current.get(held.store)?.();
        listen(back.id, held.store);
      }
      setFile(next);
      setCurrent(back.id);
      setSaid(words.pageRestored(held.name));
    }
    setHeld(null);
  };

  const dropHeld = () => {
    setHeld(was => {
      if (was) {
        offs.current.get(was.store)?.();
        offs.current.delete(was.store);
      }
      return null;
    });
  };

  const pages = React.useMemo<EditorPages>(
    () => ({
      file,
      current: page.id,
      plainDocument: plain && file.pages.length === 1,
      nameOf,
      show,
      follow,
      linkedPage: href => {
        const id = readPageLink(href);
        return id === undefined
          ? undefined
          : fileRef.current.pages.find(p => p.id === id);
      },
      linkTo: pageLink,
      addPage: actions.add,
      addPages: actions.addPages,
      openFile: actions.open,
      readFile: value => coerceFile(value).file,
    }),
    [file, page.id, plain, nameOf, show, follow, actions]
  );

  // biome-ignore lint/correctness/useExhaustiveDependencies: the handlers read the latest held page
  const frame = React.useMemo<PagesFrame>(
    () => ({
      key: page.id,
      strip: controls => (
        <Strip
          controls={controls}
          pages={file.pages}
          current={page.id}
          nameOf={nameOf}
          onShow={id => show(id)}
          onAdd={() => actions.add()}
          onRename={actions.rename}
          onDuplicate={actions.duplicate}
          onMove={actions.move}
          onDelete={actions.remove}
          deleted={held}
          onUndoDelete={undoDelete}
          onDeletedGone={dropHeld}
          said={said}
          full={file.pages.length >= FILE_LIMITS.pages}
        />
      ),
      inside: <PageView views={views.current} pending={pending} tick={tick} />,
      onCanvasClick(event) {
        if (!store.getState().policy.readOnly) return;
        const hit = (event.target as Element).closest?.(
          '[data-drawsmith-kind=node][data-drawsmith-id]'
        );
        const id = hit?.getAttribute('data-drawsmith-id');
        const link = store.getState().doc.nodes.find(n => n.id === id)?.link;
        if (link && follow(link)) event.preventDefault();
      },
      onCanvasKey(event) {
        if (event.key !== 'Enter' || event.defaultPrevented) return;
        const state = store.getState();
        if (!state.policy.readOnly || state.selection.length !== 1) return;
        const link = state.doc.nodes.find(
          n => n.id === state.selection[0]
        )?.link;
        if (link && follow(link)) event.preventDefault();
      },
    }),
    [file, page.id, nameOf, show, follow, actions, held, said, tick, store]
  );

  const {
    file: _file,
    defaultFile: _defaultFile,
    onFileChange: _onFileChange,
    doc: _doc,
    defaultDoc: _defaultDoc,
    ...rest
  } = props;
  return (
    <PagesContext.Provider value={pages}>
      <PagesFrameContext.Provider value={frame}>
        <Shell {...rest} store={store} />
      </PagesFrameContext.Provider>
    </PagesContext.Provider>
  );
}

/** The strip, told whether the editor changes anything. */
function Strip(
  props: Omit<React.ComponentProps<typeof PageStrip>, 'readOnly'>
): React.JSX.Element {
  const { readOnly } = useAbilities();
  return <PageStrip {...props} readOnly={readOnly} />;
}

/**
 * Inside the editor, with the session of the page shown: keeps the camera
 * of a page while another is shown and gives it back on return, and
 * selects and centres the element a link asked for once the page is
 * drawn.
 */
function PageView({
  views,
  pending,
  tick,
}: {
  views: Map<string, View>;
  pending: React.RefObject<{ page: string; element?: string } | null>;
  tick: number;
}): null {
  const session = useEditorSession();
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new tick asks for the page to be shown again
  React.useEffect(() => {
    if (!session) return;
    const id = currentPageOf(session);
    let done = false;
    // Whether the camera the page is shown with is set, so the canvas's
    // own first fit is never kept as the page's camera.
    let shown = false;
    let frame = 0;
    const settle = () => {
      if (done || session.getStatus() !== 'ok' || !session.getGeometry())
        return;
      done = true;
      // After the canvas's own first fit.
      frame = requestAnimationFrame(() => {
        shown = true;
        const asked = pending.current;
        if (asked?.page === id) pending.current = null;
        const element = asked && asked.page === id ? asked.element : undefined;
        const box = element
          ? (session.getGeometry()?.nodes.find(n => n.id === element) ??
            session.getGeometry()?.groups?.find(g => g.id === element))
          : undefined;
        if (element && box) {
          session.store.select([element]);
          const view = session.viewport.get();
          const seen = session.viewport.visibleRect();
          const w = seen.w * view.zoom;
          const h = seen.h * view.zoom;
          session.viewport.set({
            zoom: view.zoom,
            x: w / 2 - (box.x + box.w / 2) * view.zoom,
            y: h / 2 - (box.y + box.h / 2) * view.zoom,
          });
          return;
        }
        const kept = id ? views.get(id) : undefined;
        if (kept) session.viewport.set(kept);
      });
    };
    settle();
    const off = session.subscribe(settle);
    // The camera, kept as it moves, for when the page is shown again.
    const offView = session.viewport.subscribe(view => {
      if (shown && id) views.set(id, { x: view.x, y: view.y, zoom: view.zoom });
    });
    return () => {
      off();
      offView();
      cancelAnimationFrame(frame);
    };
  }, [session, views, pending, tick]);
  return null;
}

/** The page a session edits, by the store it was made on. */
const pageOfStore = new WeakMap<DiagramStore, string>();
function currentPageOf(session: { store: DiagramStore }): string | undefined {
  return pageOfStore.get(session.store);
}
