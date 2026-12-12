'use client';

import { useState } from 'react';
import { Editor } from '@/components/lineweight/editor/editor';
import { EDITOR_LABELS_AR } from '@/components/lineweight/editor/labels-ar';
import plan from '../../lib/launch-plan.json';
import { roadmap } from '../../lib/roadmap';
import { LABELS_AR } from '../../lib/roadmap-arabic';

const KINDS = [roadmap];

export function RoadmapEditor() {
  const [arabic, setArabic] = useState(false);
  return (
    <div>
      <button
        type='button'
        aria-pressed={arabic}
        onClick={() => setArabic(a => !a)}
      >
        {arabic ? 'Show in English' : 'Show in Arabic'}
      </button>
      <div style={{ height: 740, marginTop: 8 }}>
        {/* [!mark editor:14] */}
        <Editor
          defaultDoc={plan}
          kinds={KINDS}
          fileName='Launch plan'
          templates={null}
          lists={false}
          minimap={false}
          compact
          pressToPan
          // [!mark language:4] [!note Each a value made once, so the editor merges the words once.]
          dir={arabic ? 'rtl' : 'ltr'}
          {...(arabic
            ? { labels: LABELS_AR, editorLabels: EDITOR_LABELS_AR }
            : {})}
        />
      </div>
    </div>
  );
}
