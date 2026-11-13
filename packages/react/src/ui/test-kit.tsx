/* Test support for the kit's parts; nothing in the kit imports this. It
   reaches the editor only through @drawsmith/react/edit, as a host does. */

import type { DiagramDoc } from '@drawsmith/core';
import {
  type CommandEntry,
  createDiagramStore,
  type DiagramStore,
} from '@drawsmith/core/edit';
import {
  Canvas,
  EditorRoot,
  type EditorSession,
  type KeyBinding,
  type LabelsInput,
  useEditorSession,
} from '@drawsmith/react/edit';
import type { ReactNode } from 'react';
import { type UiLabelsInput, UiLabelsProvider } from './labels';

/** Two labelled nodes joined by an edge with a bend, and a frame. */
export const DOC: DiagramDoc = {
  version: 1,
  nodes: [
    { id: 'a', label: 'Start', x: 0, y: 0 },
    { id: 'b', label: 'End', x: 240, y: 0 },
  ],
  edges: [
    {
      id: 'e',
      from: 'a',
      to: 'b',
      waypoints: [{ x: 160, y: 120 }],
    },
  ],
} as DiagramDoc;

/** The session the hooks see, for the test to read. */
export const seen: { editor: EditorSession | null } = { editor: null };

function Probe(): null {
  seen.editor = useEditorSession();
  return null;
}

/** An `EditorRoot` with a canvas and `children`, on platform `other`. */
export function Kit(props: {
  store: DiagramStore;
  children?: ReactNode;
  labels?: LabelsInput;
  ui?: UiLabelsInput;
  canvas?: boolean;
  bindings?: (defaults: readonly KeyBinding[]) => readonly KeyBinding[];
  commands?: readonly CommandEntry[];
}): ReactNode {
  return (
    <EditorRoot
      store={props.store}
      platform='other'
      {...(props.labels ? { labels: props.labels } : {})}
      {...(props.bindings ? { bindings: props.bindings } : {})}
      {...(props.commands ? { commands: props.commands } : {})}
    >
      <UiLabelsProvider {...(props.ui ? { labels: props.ui } : {})}>
        <Probe />
        {props.children}
        {props.canvas === false ? null : <Canvas />}
      </UiLabelsProvider>
    </EditorRoot>
  );
}

/** A store over the test document. */
export function store(doc: DiagramDoc = DOC): DiagramStore {
  return createDiagramStore({ doc });
}

/** Every value of a dictionary replaced by `mark`: strings, and functions
 *  that return it, deeply. */
export function marked<T>(value: T, mark: string): T {
  if (typeof value === 'string') return mark as T;
  if (typeof value === 'function') return (() => mark) as T;
  if (value && typeof value === 'object')
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [k, marked(v, mark)])
    ) as T;
  return value;
}
