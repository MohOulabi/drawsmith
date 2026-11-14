'use client';

// The editing half of the first screen, loaded only once the reply has
// arrived (or the reader reached for the drawing first): the real editing
// session on the drawing the reply became, a correction made by hand in
// it, and the reply's text kept in step with whatever is done next.

import type { DiagramDoc } from '@drawsmith/core';
import { relabel } from '@drawsmith/core/edit';
import { toMermaid } from '@drawsmith/core/mermaid/write';
import type { Viewport } from '@drawsmith/react';
import {
  Canvas,
  EditorRoot,
  useDiagramStore,
  useDoc,
  useEditorSession,
  useHistory,
} from '@drawsmith/react/edit';
import * as React from 'react';
import { createPortal } from 'react-dom';
import { EDITOR_AR } from '@/components/editor/engine-labels-ar';
import { RedoIcon } from '@/components/icons/redo';
import { UndoIcon } from '@/components/icons/undo';
import { Button } from '@/components/ui/button';
import { LINEWEIGHT_THEME } from '@/lib/lineweight-theme';
import type { LineMark } from '../code';
import { COPY, type Lang } from '../copy';
import { layDoc, PANE_WIDTH } from '../formats';
import { setHeroDoc } from '../shared';
import { type Reply, relabelLine, replyText } from '../sources';

/** What the reply's pane shows once the drawing is in the editor. */
export interface PaneText {
  text: string;
  marks: LineMark[];
  /** The document as the editor holds it, as JSON text, with the lines of
   *  the nodes a person renamed marked. */
  json: string;
  jsonMarks: LineMark[];
  /** Written afresh from the document, because its structure changed. */
  rewritten: boolean;
  /** The number, counted inside the fence, of the first line a person
   *  changed, or 0. */
  changedLine: number;
}

/** What the page's checks read of the first screen's editor. */
declare global {
  interface Window {
    homeStage?: {
      store: ReturnType<typeof useDiagramStore>;
      session: () => ReturnType<typeof useEditorSession>;
    };
  }
}

function sameStructure(a: DiagramDoc, b: DiagramDoc): boolean {
  if (a.nodes.length !== b.nodes.length) return false;
  if (a.edges.length !== b.edges.length) return false;
  if ((a.groups?.length ?? 0) !== (b.groups?.length ?? 0)) return false;
  const nodes = new Set(a.nodes.map(n => n.id));
  if (!b.nodes.every(n => nodes.has(n.id))) return false;
  return a.edges.every((e, i) => {
    const f = b.edges[i];
    return (
      !!f &&
      f.id === e.id &&
      f.from === e.from &&
      f.to === e.to &&
      (f.label ?? '') === (e.label ?? '')
    );
  });
}

/** The reply's text for the document as it is: the model's own lines with
 *  each renamed node's label changed in place, or, once the structure
 *  differs, the document written as Mermaid. */
export function paneFor(
  reply: Reply,
  initial: DiagramDoc,
  doc: DiagramDoc,
  width: number = PANE_WIDTH.stage
): PaneText {
  const laid = layDoc(doc, width);
  const json = laid.text;
  const jsonMarks: LineMark[] = json.split('\n').map(() => undefined);
  for (const n of doc.nodes) {
    const was = initial.nodes.find(m => m.id === n.id);
    const at = laid.lines.get(n.id);
    if (!was || !at || (was.label ?? '') === (n.label ?? '')) continue;
    for (let i = at[0]; i <= at[1]; i++) jsonMarks[i] = 'hand';
  }
  if (!sameStructure(initial, doc)) {
    return {
      text: toMermaid(doc).text.trimEnd(),
      marks: [],
      json,
      jsonMarks,
      rewritten: true,
      changedLine: 0,
    };
  }
  const lines = replyText(reply).trimEnd().split('\n');
  const fenceAt = lines.findIndex(l => l.startsWith('```'));
  const marks: LineMark[] = lines.map(() => undefined);
  let changedLine = 0;
  for (const node of doc.nodes) {
    const was = initial.nodes.find(n => n.id === node.id);
    if (!was || (was.label ?? '') === (node.label ?? '')) continue;
    for (let i = fenceAt + 1; i < lines.length; i++) {
      const line = lines[i] ?? '';
      const next = relabelLine(line, node.id, node.label ?? '');
      if (next === line) continue;
      lines[i] = next;
      marks[i] = 'hand';
      const n = i - fenceAt;
      if (!changedLine || n < changedLine) changedLine = n;
      break;
    }
  }
  return {
    text: lines.join('\n'),
    marks,
    json,
    jsonMarks,
    rewritten: false,
    changedLine,
  };
}

/** Undo and redo, from the editor's history, put in the stage's bar. */
function HistoryButtons({ lang }: { lang: Lang }): React.JSX.Element {
  const t = COPY[lang];
  const { canUndo, canRedo, undo, redo } = useHistory();
  return (
    <>
      <Button
        variant='ghost'
        size='sm'
        onClick={undo}
        disabled={!canUndo}
        data-stage='undo'
      >
        <UndoIcon />
        {t.stage.undo}
      </Button>
      <Button
        variant='ghost'
        size='sm'
        onClick={redo}
        disabled={!canRedo}
        data-stage='redo'
      >
        <RedoIcon />
        {t.stage.redo}
      </Button>
    </>
  );
}

/** Watches the editor: says when it has drawn, keeps the pane's text in
 *  step, makes the one correction, and hands the document on. */
function Watcher({
  reply,
  initial,
  correct,
  reduced,
  host,
  viewNow,
  onReady,
  onPane,
}: {
  reply: Reply;
  initial: DiagramDoc;
  correct: boolean;
  reduced: boolean;
  host: HTMLElement | null;
  viewNow: () => Viewport | null;
  onReady: () => void;
  onPane: (pane: PaneText) => void;
}): null {
  const store = useDiagramStore();
  const session = useEditorSession();
  const { doc } = useDoc();
  const now = React.useRef(session);
  now.current = session;
  const [drawn, setDrawn] = React.useState(false);

  React.useEffect(() => {
    window.homeStage = { store, session: () => now.current };
  }, [store]);

  // Ready once the session has drawn the document.
  React.useEffect(() => {
    if (drawn || !session) return;
    let frame = 0;
    const look = () => {
      if ((session.getScene()?.items.length ?? 0) > 1) {
        const view = viewNow();
        if (view) session.viewport.set(view);
        setDrawn(true);
        onReady();
      } else frame = requestAnimationFrame(look);
    };
    look();
    return () => cancelAnimationFrame(frame);
  }, [session, drawn, onReady, viewNow]);

  React.useEffect(() => {
    onPane(
      paneFor(
        reply,
        initial,
        doc,
        window.matchMedia('(max-width: 760px)').matches
          ? PANE_WIDTH.phoneNumbered
          : PANE_WIDTH.stage
      )
    );
    setHeroDoc(doc);
  }, [doc, reply, initial, onPane]);

  // The correction: the node is selected, as a person's click would, then
  // renamed, as one undo step. A reader who touches the drawing first
  // keeps it as it was.
  React.useEffect(() => {
    if (!drawn || !correct) return;
    let touched = false;
    const svg = host;
    const mark = () => {
      touched = true;
    };
    svg?.addEventListener('pointerdown', mark);
    svg?.addEventListener('keydown', mark);
    const timers: number[] = [];
    const later = (ms: number, fn: () => void) =>
      timers.push(window.setTimeout(() => !touched && fn(), ms));
    const rename = () =>
      store.run(relabel, { id: reply.fix.id, label: reply.fix.label });
    if (reduced) rename();
    else {
      later(500, () => store.select([reply.fix.id]));
      later(1300, rename);
      later(2300, () => store.select([]));
    }
    return () => {
      for (const id of timers) clearTimeout(id);
      svg?.removeEventListener('pointerdown', mark);
      svg?.removeEventListener('keydown', mark);
    };
  }, [drawn, correct, reduced, store, reply, host]);
  return null;
}

/** The first screen's editor: the canvas on the drawing the reply became,
 *  with undo and redo in the stage's bar. */
export default function StageEditor({
  doc,
  reply,
  lang,
  correct,
  reduced,
  bar,
  host,
  viewNow,
  onReady,
  onPane,
}: {
  doc: DiagramDoc;
  reply: Reply;
  lang: Lang;
  correct: boolean;
  reduced: boolean;
  bar: HTMLElement | null;
  /** The element round the canvas: a press or a key in it before the
   *  correction is made keeps the drawing as the reader has it. */
  host: HTMLElement | null;
  /** Where the viewer shows the drawing, for the editor to take. */
  viewNow: () => Viewport | null;
  onReady: () => void;
  onPane: (pane: PaneText) => void;
}): React.JSX.Element {
  const t = COPY[lang];
  return (
    <EditorRoot
      defaultDoc={doc}
      theme={LINEWEIGHT_THEME}
      {...(lang === 'ar' ? { labels: EDITOR_AR } : {})}
    >
      <div className='stage-editor'>
        <Canvas
          theme={LINEWEIGHT_THEME}
          title={t.stage.canvasTitle}
          style={{ width: '100%', height: '100%' }}
        />
      </div>
      <Watcher
        reply={reply}
        initial={doc}
        correct={correct}
        reduced={reduced}
        host={host}
        viewNow={viewNow}
        onReady={onReady}
        onPane={onPane}
      />
      {bar ? createPortal(<HistoryButtons lang={lang} />, bar) : null}
    </EditorRoot>
  );
}
