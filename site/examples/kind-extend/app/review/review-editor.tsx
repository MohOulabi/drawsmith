'use client';

import { Editor } from '@/components/lineweight/editor/editor';
import questions from '../../lib/questions.json';
import { reviewMap } from '../../lib/review-map';

// [!mark kinds:1] [!note Made once, outside the component, so the editor gets the same list on every render.]
const KINDS = [reviewMap];

export function ReviewEditor() {
  return (
    <div style={{ height: 700 }}>
      <Editor
        defaultDoc={questions}
        kinds={KINDS}
        fileName='Launch questions'
        templates={null}
        lists={false}
        minimap={false}
        compact
        pressToPan
      />
    </div>
  );
}
