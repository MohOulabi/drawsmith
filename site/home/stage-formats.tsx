'use client';

// The stage's pane once the drawing is in the editor: the document the
// editor holds and the reply as written, as tabs, each following every
// edit. Changing the tab changes the text, never the drawing.

import type * as React from 'react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { COPY, type Lang } from './copy';
import type { PaneText } from './live/stage-editor';
import { LiveCode } from './live-code';

export function StageFormats({
  lang,
  pane,
  value,
  onValueChange,
}: {
  lang: Lang;
  pane: PaneText;
  value: string;
  onValueChange: (value: string) => void;
}): React.JSX.Element {
  const t = COPY[lang];
  return (
    <Tabs
      value={value}
      onValueChange={onValueChange}
      className='formats pane-formats'
      dir={lang === 'ar' ? 'rtl' : 'ltr'}
      data-formats=''
    >
      <TabsList aria-label={t.formats.label} className='formats-tabs'>
        <TabsTrigger value='drawsmith' data-format='drawsmith'>
          {t.formats.drawsmith}
        </TabsTrigger>
        <TabsTrigger value='second' data-format='second'>
          {pane.rewritten ? t.formats.mermaid : t.formats.asWritten}
        </TabsTrigger>
      </TabsList>
      <TabsContent value='drawsmith' className='formats-pane formats-doc'>
        <LiveCode
          text={pane.json}
          lang='json'
          numbered
          marks={pane.jsonMarks}
        />
      </TabsContent>
      <TabsContent value='second' className='formats-pane'>
        <LiveCode
          text={pane.text}
          lang={pane.rewritten ? 'mermaid' : 'reply'}
          numbered
          reply={!pane.rewritten}
          marks={pane.marks}
        />
      </TabsContent>
    </Tabs>
  );
}
