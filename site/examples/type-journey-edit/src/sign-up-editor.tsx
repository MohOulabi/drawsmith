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

// [!mark stages:11] [!note A stage is a stack with a title band over its tasks. Its tasks are the cards it holds.]
function isStage(doc: DiagramDoc, id: Id | undefined): boolean {
  const group = doc.groups?.find(g => g.id === id);
  return Boolean(group?.style?.header);
}

/** The stage that is selected, or holds the selected task. */
function stageOf(doc: DiagramDoc, id: Id | undefined): Id | undefined {
  if (isStage(doc, id)) return id;
  const task = doc.nodes.find(n => n.id === id);
  return isStage(doc, task?.group) ? task?.group : undefined;
}

// [!mark task] [!note A new task scores 3, which is sky. Its lines are the name, the score and who takes part.]
const NEW_TASK = { label: 'New task\n3/5\nVisitor', style: { color: 'sky' } };

function Toolbar() {
  const { doc } = useDoc();
  const { ids } = useSelection();
  const selected = ids.length === 1 ? ids[0] : undefined;
  const stage = stageOf(doc, selected);
  // [!mark commands:4] [!note The arguments change only when the selection does, so each command is asked once per change.]
  const task = useMemo(() => ({ id: selected, node: NEW_TASK }), [selected]);
  const atStage = useMemo(() => ({ id: stage }), [stage]);
  const addTask = useCommand('addChild', task);
  const addStage = useCommand('addSibling', atStage);
  const { undo, canUndo } = useHistory();

  // [!mark count:2] [!note What a person sees: the stages with a title band, and the task cards under them.]
  const stages = (doc.groups ?? []).filter(g => isStage(doc, g.id));
  const tasks = doc.nodes.filter(n => isStage(doc, n.group));
  return (
    <div className='mb-2 flex flex-wrap items-center gap-2'>
      {/* [!mark buttons:17] */}
      <button
        type='button'
        onClick={() => addTask.run()}
        disabled={!stage || !addTask.enabled}
      >
        Add a task
      </button>
      <button
        type='button'
        onClick={() => addStage.run()}
        disabled={!stage || !addStage.enabled}
      >
        Add a stage
      </button>
      <button type='button' onClick={undo} disabled={!canUndo}>
        Undo
      </button>
      <span>
        {tasks.length} tasks in {stages.length} stages. Click a stage or a task.
      </span>
    </div>
  );
}

/** The document written back as journey text, as it is now. */
function Text() {
  const { doc } = useDoc();
  // [!mark text:1]
  const text = useMemo(() => toMermaid(doc).text, [doc]);
  return <pre className='mt-2 overflow-x-auto text-xs'>{text}</pre>;
}

// [!mark points] [!note connectedCopy answers a click on a connection point. On a task it adds the next task in its stage, with no line. One array for the editor's life.]
const EXTENSIONS: readonly EditorExtension[] = [connectedCopy];

export function SignUpEditor({ initialDoc }: { initialDoc: DiagramDoc }) {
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
