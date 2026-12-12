'use client';

import { useEffect, useState } from 'react';
import { Editor } from '@/components/lineweight/editor/editor';
import { EDITOR_LABELS_AR } from '@/components/lineweight/editor/labels-ar';
import plan from '../../lib/launch-plan.json';
import { roadmap } from '../../lib/roadmap';
import { LABELS_AR } from '../../lib/roadmap-arabic';

const KINDS = [roadmap];

// [!mark answer:8] [!note Stands for an answer from your server or a model, which arrives a little at a time.]
const ANSWER = `roadmap: Mobile app
Discovery, 2 weeks, done
Prototype, 3 weeks, doing
  * Tested with five people
Build, 6 weeks
Store review, 2 weeks
Prototype -> Build
`;

/** An empty roadmap, for a writing to start from. */
const EMPTY = { version: 1, kind: 'custom:roadmap', nodes: [], edges: [] };

export function RoadmapEditor() {
  const [arabic, setArabic] = useState(false);
  // [!mark writing:2] [!note How much of the answer has arrived, or null before the first writing.]
  const [arrived, setArrived] = useState<number | null>(null);
  const [run, setRun] = useState(0);

  // [!mark timer:5]
  useEffect(() => {
    if (arrived === null || arrived >= ANSWER.length) return;
    const timer = setTimeout(() => setArrived(n => (n ?? 0) + 4), 30);
    return () => clearTimeout(timer);
  }, [arrived]);

  return (
    <div>
      <button
        type='button'
        aria-pressed={arabic}
        onClick={() => setArabic(a => !a)}
      >
        {arabic ? 'Show in English' : 'Show in Arabic'}
      </button>{' '}
      <button
        type='button'
        onClick={() => {
          setRun(r => r + 1);
          setArrived(0);
        }}
      >
        Write a new plan as it arrives
      </button>
      <div style={{ height: 740, marginTop: 8 }}>
        <Editor
          // [!note A new key starts a new editor, here on an empty roadmap.]
          key={run}
          defaultDoc={run === 0 ? plan : EMPTY}
          kinds={KINDS}
          fileName='Launch plan'
          templates={null}
          lists={false}
          minimap={false}
          compact
          pressToPan
          dir={arabic ? 'rtl' : 'ltr'}
          {...(arabic
            ? { labels: LABELS_AR, editorLabels: EDITOR_LABELS_AR }
            : {})}
          // [!mark stream:3] [!note The kind's read takes the text so far each time, as it would any arriving text.]
          source={arrived === null ? undefined : ANSWER.slice(0, arrived)}
          streaming={arrived !== null && arrived < ANSWER.length}
          read={roadmap.read}
        />
      </div>
    </div>
  );
}
