'use client';

import type { DiagramDoc, Id } from '@drawsmith/core';
import { toMermaid } from '@drawsmith/core/mermaid/write';
import {
  Canvas,
  connectedCopy,
  type EditorExtension,
  EditorRoot,
  useCommand,
  useDoc,
  useHistory,
  useSelection,
} from '@drawsmith/react/edit';
import { useMemo } from 'react';

// [!mark periods:11] [!note A period is a stack with a title band and a dashed rail. Its events are the nodes it holds.]
function isPeriod(doc: DiagramDoc, id: Id | undefined): boolean {
  const group = doc.groups?.find(g => g.id === id);
  return Boolean(group?.style?.header && group.style.rail);
}

/** The period that is selected, or holds the selected event. */
function periodOf(doc: DiagramDoc, id: Id | undefined): Id | undefined {
  if (isPeriod(doc, id)) return id;
  const event = doc.nodes.find(n => n.id === id);
  return isPeriod(doc, event?.group) ? event?.group : undefined;
}

function Toolbar() {
  const { doc } = useDoc();
  const { ids } = useSelection();
  const selected = ids.length === 1 ? ids[0] : undefined;
  const period = periodOf(doc, selected);
  // [!mark commands:11] [!note The arguments change only when the selection does, so each command is asked once per change.]
  const event = useMemo(
    () => ({ id: selected, node: { label: 'New event' } }),
    [selected]
  );
  const before = useMemo(() => ({ id: period, dir: 'before' }), [period]);
  const after = useMemo(() => ({ id: period, dir: 'after' }), [period]);
  const atPeriod = useMemo(() => ({ id: period }), [period]);
  const addEvent = useCommand('addChild', event);
  const addPeriod = useCommand('addSibling', atPeriod);
  const earlier = useCommand('moveSibling', before);
  const later = useCommand('moveSibling', after);
  const { undo, canUndo } = useHistory();

  // [!mark count:2] [!note What a person sees: the periods with a title band and a rail, and the events in them.]
  const periods = (doc.groups ?? []).filter(g => isPeriod(doc, g.id));
  const events = doc.nodes.filter(n => isPeriod(doc, n.group));
  return (
    <div className='mb-2 flex flex-wrap items-center gap-2'>
      {/* [!mark buttons:30] */}
      <button
        type='button'
        onClick={() => addEvent.run()}
        disabled={!period || !addEvent.enabled}
      >
        Add an event
      </button>
      <button
        type='button'
        onClick={() => addPeriod.run()}
        disabled={!period || !addPeriod.enabled}
      >
        Add a period
      </button>
      <button
        type='button'
        onClick={() => earlier.run()}
        disabled={!period || !earlier.enabled}
      >
        Move the period earlier
      </button>
      <button
        type='button'
        onClick={() => later.run()}
        disabled={!period || !later.enabled}
      >
        Move the period later
      </button>
      <button type='button' onClick={undo} disabled={!canUndo}>
        Undo
      </button>
      <span>
        {events.length} events in {periods.length} periods. Click a period or an
        event.
      </span>
    </div>
  );
}

/** The document written back as timeline text, as it is now. */
function Text() {
  const { doc } = useDoc();
  // [!mark text:1]
  const text = useMemo(() => toMermaid(doc).text, [doc]);
  return <pre className='mt-2 overflow-x-auto text-xs'>{text}</pre>;
}

// [!mark points] [!note connectedCopy answers a click on a connection point. On an event it adds the next event in its period, with no line. One array for the editor's life.]
const EXTENSIONS: readonly EditorExtension[] = [connectedCopy];

export function ReleasesEditor({ initialDoc }: { initialDoc: DiagramDoc }) {
  return (
    // [!mark editor:5]
    <EditorRoot defaultDoc={initialDoc} extensions={EXTENSIONS}>
      <Toolbar />
      {/* [!note pressToPan leaves the wheel to the page until the canvas is pressed. A full-page editor leaves it out.] */}
      <Canvas style={{ height: 420 }} colors='system' pressToPan />
      <Text />
    </EditorRoot>
  );
}
