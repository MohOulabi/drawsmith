'use client';

// The workflow section's live part, loaded when the section nears the
// view: the editor on a small workflow, its steps drawn as cards, the
// workflow's connection rule, and a run played as marks.

import type { DiagramDoc } from '@drawsmith/core';
import { createTheme } from '@drawsmith/core/theme';
import { createMarks, type RenderNode } from '@drawsmith/react';
import {
  Canvas,
  EditorRoot,
  useConnectionRefusal,
  useDiagramStore,
  useEditorSession,
} from '@drawsmith/react/edit';
import * as React from 'react';
import { EDITOR_AR } from '@/components/editor/engine-labels-ar';
import { PlayIcon } from '@/components/icons/play';
import { Button } from '@/components/ui/button';
import { LINEWEIGHT_THEME } from '@/lib/lineweight-theme';
import { COPY, type Copy, type Lang } from '../copy';
import {
  flowCanConnect,
  RUN,
  RUN_MARKS,
  sampleFlow,
  stepShapes,
  typeOf,
} from '../flow-steps';

/** Lineweight with the run's states as marks. */
const THEME = createTheme({ marks: RUN_MARKS }, LINEWEIGHT_THEME);

/** What the page's check reads of the workflow. */
declare global {
  interface Window {
    homeFlow?: {
      store: ReturnType<typeof useDiagramStore>;
      session: () => ReturnType<typeof useEditorSession>;
      marks: ReturnType<typeof createMarks>;
    };
  }
}

function ForChecks({ marks }: { marks: ReturnType<typeof createMarks> }): null {
  const store = useDiagramStore();
  const session = useEditorSession();
  const now = React.useRef(session);
  now.current = session;
  React.useEffect(() => {
    window.homeFlow = { store, session: () => now.current, marks };
  }, [store, marks]);
  return null;
}

/** The last refused line's reason, or the run's state, said politely. */
function Status({ t, said }: { t: Copy; said: string }): React.JSX.Element {
  const refusal = useConnectionRefusal();
  const [shown, setShown] = React.useState('');
  React.useEffect(() => {
    if (refusal?.reason) setShown(refusal.reason);
  }, [refusal]);
  React.useEffect(() => {
    if (said) setShown(said);
  }, [said]);
  return (
    <p
      className='flow-status'
      role='status'
      data-refused={refusal ? '' : undefined}
    >
      {shown || t.flow.try}
    </p>
  );
}

export default function FlowEditor({
  lang,
}: {
  lang: Lang;
}): React.JSX.Element {
  const t = COPY[lang];
  const rtl = lang === 'ar';
  const [doc] = React.useState<DiagramDoc>(() => sampleFlow(t, lang));
  const [shapes] = React.useState(() => stepShapes(rtl));
  const [marks] = React.useState(() => createMarks());
  const canConnect = React.useMemo(() => flowCanConnect(t.flow.reasons), [t]);
  const [running, setRunning] = React.useState(false);
  const [ran, setRan] = React.useState(false);
  const [said, setSaid] = React.useState('');
  const timers = React.useRef<number[]>([]);

  const renderNode = React.useCallback<RenderNode>(
    (node, state) => {
      const stepType = typeOf(node);
      if (!stepType) return undefined;
      const mark = state.mark?.split(' ')[0];
      const chip =
        mark === 'running' || mark === 'done' || mark === 'skipped'
          ? t.flow.states[mark]
          : '';
      return (
        <div className='step-card' data-step-type={stepType} data-mark={mark}>
          <span className='step-type'>{t.flow.stepTypes[stepType]}</span>
          <span className='step-name'>{node.label}</span>
          {chip ? <span className='step-chip'>{chip}</span> : null}
        </div>
      );
    },
    [t]
  );

  const stop = React.useCallback(() => {
    for (const id of timers.current) window.clearTimeout(id);
    timers.current = [];
  }, []);
  React.useEffect(() => stop, [stop]);

  const run = () => {
    stop();
    marks.set({});
    setRunning(true);
    setSaid(t.flow.running);
    for (const step of RUN)
      timers.current.push(
        window.setTimeout(() => marks.update(step.marks), step.at)
      );
    const end = (RUN.at(-1)?.at ?? 0) + 400;
    timers.current.push(
      window.setTimeout(() => {
        setRunning(false);
        setRan(true);
        setSaid(t.flow.ended);
      }, end)
    );
  };

  return (
    <EditorRoot
      defaultDoc={doc}
      theme={THEME}
      shapes={shapes}
      canConnect={canConnect}
      marks={marks}
      {...(rtl ? { labels: EDITOR_AR } : {})}
    >
      <div className='flow-canvas'>
        <Canvas
          renderNode={renderNode}
          title={t.flow.canvas}
          style={{ width: '100%', height: '100%' }}
        />
      </div>
      <div className='flow-bar'>
        <Button onClick={run} disabled={running} data-flow='run'>
          <PlayIcon />
          {ran ? t.flow.again : t.flow.run}
        </Button>
        <Status t={t} said={said} />
      </div>
      <ForChecks marks={marks} />
    </EditorRoot>
  );
}
