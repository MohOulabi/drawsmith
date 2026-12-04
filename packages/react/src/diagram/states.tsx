// What a diagram shows when there is no drawing: while the first one is
// made, for a Mermaid type that cannot be drawn yet, for empty input and
// when the input cannot be drawn. Quiet by default, replaceable by the host.

import type { CSSProperties, ReactElement, ReactNode } from 'react';
import type { DiagramProps } from './diagram';
import type { DiagramProgress, DiagramResult } from './draw';
import type { DiagramLoading } from './use-diagram-scene';

const BOX: CSSProperties = {
  boxSizing: 'border-box',
  height: '100%',
  minHeight: 160,
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 6,
  padding: 24,
  textAlign: 'center',
  color: 'var(--drawsmith-muted, #6b7280)',
  font: '14px/1.45 var(--drawsmith-font, system-ui, sans-serif)',
};

const STRONG: CSSProperties = {
  color: 'var(--drawsmith-ink, inherit)',
  fontWeight: 500,
};

/** Hidden from sight, read by screen readers. */
export const HIDDEN: CSSProperties = {
  position: 'absolute',
  width: 1,
  height: 1,
  overflow: 'hidden',
  clip: 'rect(0 0 0 0)',
  whiteSpace: 'nowrap',
};

/** How long a first drawing stays quiet before it says what it is doing,
 *  in ms: anything drawn sooner never shows a word, and half a second is
 *  about when a reader starts to wonder whether anything is happening. */
export const SAY_PROGRESS_AFTER = 500;

/** The words a diagram says while a slow first drawing runs. The viewer has
 *  no dictionary of its own; a host says its own words with
 *  `renderLoading`, which is given the state's `progress`. */
const PROGRESS_WORDS = {
  reading: 'Reading the diagram…',
  measuring: (nodes: string) => `Measuring ${nodes}…`,
  'laying-out': (nodes: string) => `Laying out ${nodes}…`,
  drawing: (nodes: string) => `Drawing ${nodes}…`,
  nodes: (n: number) =>
    `${n.toLocaleString('en-US')} node${n === 1 ? '' : 's'}`,
  diagram: 'the diagram',
} as const;

/** What a diagram says while it is at `progress`. */
export function progressWords(progress: DiagramProgress | undefined): string {
  const step = progress?.step ?? 'reading';
  if (step === 'reading') return PROGRESS_WORDS.reading;
  const nodes =
    progress?.nodes === undefined
      ? PROGRESS_WORDS.diagram
      : PROGRESS_WORDS.nodes(progress.nodes);
  return PROGRESS_WORDS[step](nodes);
}

/** Readable names of the Mermaid types that are recognised but not drawn. */
const TYPE_NAMES: Record<string, string> = {
  sequence: 'Sequence diagrams',
  class: 'Class diagrams',
  er: 'Entity relationship diagrams',
  state: 'State diagrams',
  mindmap: 'Mind maps',
  gantt: 'Gantt charts',
  pie: 'Pie charts',
  journey: 'User journeys',
  gitGraph: 'Git graphs',
  timeline: 'Timelines',
  quadrant: 'Quadrant charts',
  requirement: 'Requirement diagrams',
  c4: 'C4 diagrams',
  sankey: 'Sankey diagrams',
  xychart: 'XY charts',
  block: 'Block diagrams',
  packet: 'Packet diagrams',
  kanban: 'Kanban boards',
  radar: 'Radar charts',
};

/** How long markup still waiting for its script stays quiet, in seconds:
 *  as long as the drawing code is given to arrive once the script runs. */
const STALLED_AFTER_S = 20;

/** Words in the markup a server sent while the first drawing is made,
 *  shown only if the page's script never takes it over: the page was not
 *  hydrated, so nothing can end the wait, and the reader is told so in
 *  place of a wait for ever. A stylesheet shows them after a while; the
 *  script, once it runs, takes them out before they are ever seen. */
function Stalled(): ReactElement {
  return (
    <>
      <style>{'@keyframes drawsmith-stalled{to{visibility:visible}}'}</style>
      <span
        data-drawsmith-stalled=''
        style={{
          visibility: 'hidden',
          animation: `drawsmith-stalled 0s ${STALLED_AFTER_S}s forwards`,
        }}
      >
        The diagram could not be drawn, because this page's script has not
        started. Reload the page. On a development server, open the address it
        printed.
      </span>
    </>
  );
}

function typeName(type: string): string {
  return TYPE_NAMES[type] ?? `${type} diagrams`;
}

function Quiet({
  children,
  role = 'status',
}: {
  children: ReactNode;
  role?: string;
}): ReactElement {
  return (
    <div role={role} style={BOX}>
      {children}
    </div>
  );
}

/** The default view, or the host's, for a state with no drawing. */
export function StateView({
  state,
  props,
  slow = false,
  started = true,
}: {
  state: DiagramLoading | DiagramResult;
  props: DiagramProps;
  /** A first drawing has run long enough to say what it is doing. */
  slow?: boolean;
  /** The page's script has taken the view over. Until it has, the default
   *  loading view carries words for a page whose script never runs. */
  started?: boolean;
}): ReactNode {
  switch (state.status) {
    case 'loading':
      return props.renderLoading ? (
        props.renderLoading(state, slow)
      ) : (
        <Quiet>
          <span style={HIDDEN}>Drawing the diagram</span>
          {slow ? (
            // Said once through the diagram's own status region; shown
            // here, step by step, for sighted readers.
            <span aria-hidden='true' data-drawsmith-progress=''>
              {progressWords(state.progress)}
            </span>
          ) : null}
          {started ? null : <Stalled />}
        </Quiet>
      );
    case 'unsupported':
      if (props.renderUnsupported) return props.renderUnsupported(state);
      return (
        <Quiet>
          <span style={STRONG}>
            {typeName(state.type)} can't be drawn here yet
          </span>
          {state.source ? (
            <details style={{ maxWidth: '100%', textAlign: 'start' }}>
              <summary style={{ cursor: 'pointer', textAlign: 'center' }}>
                Show the source
              </summary>
              <pre
                style={{
                  margin: '8px 0 0',
                  padding: 12,
                  maxHeight: 240,
                  overflow: 'auto',
                  borderRadius: 8,
                  background: 'var(--drawsmith-surface, transparent)',
                  font: '12px/1.5 var(--drawsmith-font-mono, ui-monospace, monospace)',
                }}
              >
                {state.source}
              </pre>
            </details>
          ) : null}
        </Quiet>
      );
    case 'empty':
      if (props.renderEmpty) return props.renderEmpty(state);
      return (
        <Quiet>
          {state.reason === 'not-mermaid'
            ? 'No Mermaid diagram found in this text'
            : 'Nothing to draw yet'}
        </Quiet>
      );
    case 'error':
      if (props.renderError) return props.renderError(state);
      return (
        <Quiet role='alert'>
          <span style={STRONG}>This diagram could not be drawn</span>
          <span style={{ fontSize: 12.5 }}>{state.message}</span>
        </Quiet>
      );
    case 'ok':
      // Not reached: a drawn state is drawn, not described.
      return <Quiet>{null}</Quiet>;
  }
}
