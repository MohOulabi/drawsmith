'use client';

// The Edit step's live result: Lineweight's whole editor, small, on the
// corrected reply. Loaded when the step is opened or its section nears
// the view.

import type { DiagramDoc } from '@drawsmith/core';
import { loadMermaid } from '@drawsmith/core/mermaid/load';
import * as React from 'react';
import { Editor } from '@/components/editor/editor';
import { EDITOR_AR } from '@/components/editor/engine-labels-ar';
import { EDITOR_LABELS_AR } from '@/components/editor/labels-ar';
import type { Lang } from '../copy';
import { correctedMermaid, REPLY, REPLY_COLOURS } from '../sources';

/** The corrected reply as a document, each node in its pigment. */
async function docOf(lang: Lang): Promise<DiagramDoc | null> {
  const read = await loadMermaid(correctedMermaid(REPLY[lang]));
  if (read.status !== 'ok') return null;
  return {
    ...read.doc,
    nodes: read.doc.nodes.map(n => {
      const color = REPLY_COLOURS[n.id];
      return color ? { ...n, style: { ...n.style, color } } : n;
    }),
  };
}

export default function LadderEditor({
  lang,
  still,
}: {
  lang: Lang;
  /** The picture shown until the document is read. */
  still: string;
}): React.JSX.Element {
  const [doc, setDoc] = React.useState<DiagramDoc | null>(null);
  React.useEffect(() => {
    let live = true;
    void docOf(lang).then(d => live && setDoc(d));
    return () => {
      live = false;
    };
  }, [lang]);
  if (!doc)
    return (
      <div
        className='still-art'
        // biome-ignore lint/security/noDangerouslySetInnerHtml: the picture drawn when the site was built
        dangerouslySetInnerHTML={{ __html: still }}
      />
    );
  const rtl = lang === 'ar';
  return (
    <Editor
      defaultDoc={doc}
      dir={rtl ? 'rtl' : 'ltr'}
      {...(rtl ? { labels: EDITOR_AR, editorLabels: EDITOR_LABELS_AR } : {})}
      fileName='refund.mmd'
      minimap={false}
      className='ladder-editor'
    />
  );
}
