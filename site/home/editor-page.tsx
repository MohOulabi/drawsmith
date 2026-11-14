'use client';

// The editor page: Lineweight's whole editor on a sample, full window, in
// the page's language, with a way back. A demo: it keeps nothing. A click
// on a node's connection point adds a joined copy beyond it, the PNG
// exporter sits beside the editor's own, and the bar's text switch shows
// the diagram as Mermaid written from the document as it is now.

import type { DiagramDoc } from '@drawsmith/core';
import { toMermaid } from '@drawsmith/core/mermaid/write';
import { pngExporter } from '@drawsmith/export/browser';
import {
  connectedCopy,
  type EditorExtension,
  useDiagramStore,
  useDoc,
  useEditorSession,
} from '@drawsmith/react/edit';
import Link from 'next/link';
import * as React from 'react';
import { Editor } from '@/components/editor/editor';
import { EDITOR_AR } from '@/components/editor/engine-labels-ar';
import type { Exporter } from '@/components/editor/export-dialog';
import { EDITOR_LABELS_AR } from '@/components/editor/labels-ar';
import { BetaNote } from '~/components/docs-frame';
import { Mark } from '~/components/logo';
import { COPY, type Lang } from './copy';
import { frameWords } from './frame-words';

/** A click on a connection point adds a connected copy. One array, so the
 *  editor never sees a changed list. */
const EXTENSIONS: readonly EditorExtension[] = [connectedCopy];

/** What the site's check reads. */
declare global {
  interface Window {
    siteEditor?: {
      store: ReturnType<typeof useDiagramStore>;
      session: () => ReturnType<typeof useEditorSession>;
    };
  }
}

function ForChecks(): null {
  const store = useDiagramStore();
  const session = useEditorSession();
  const now = React.useRef(session);
  now.current = session;
  React.useEffect(() => {
    window.siteEditor = { store, session: () => now.current };
  }, [store]);
  return null;
}

/** The diagram as Mermaid, written from the document as it is now. */
function TextView({ title }: { title: string }): React.JSX.Element {
  const { doc } = useDoc();
  const text = React.useMemo(() => toMermaid(doc).text, [doc]);
  return (
    <div className='flex min-h-0 flex-1 flex-col'>
      <h2 className='border-b border-rule px-4 py-2.5 text-meta font-semibold'>
        {title}
      </h2>
      <pre
        dir='ltr'
        // A scrolling region is reached by Tab, so it can be read by keys.
        // biome-ignore lint/a11y/noNoninteractiveTabindex: see above
        tabIndex={0}
        className='m-0 min-h-0 flex-1 overflow-auto p-4 font-mono text-[0.8125rem] leading-relaxed'
      >
        {text}
      </pre>
    </div>
  );
}

export function EditorPage({
  lang,
  sample,
}: {
  lang: Lang;
  /** The sample, read from its Mermaid when the site was built. */
  sample: DiagramDoc;
}): React.JSX.Element {
  const t = COPY[lang];
  const rtl = lang === 'ar';
  const exporters = React.useCallback(
    (defaults: readonly Exporter[]): readonly Exporter[] => [
      ...defaults,
      pngExporter({ label: t.editorPage.png }),
    ],
    [t]
  );
  return (
    <div className='editor-page'>
      <BetaNote words={frameWords(t)} />
      <main className='editor-main'>
        <h1 className='sr-only'>{t.editorPage.title}</h1>
        <Editor
          defaultDoc={sample}
          dir={rtl ? 'rtl' : 'ltr'}
          {...(rtl
            ? { labels: EDITOR_AR, editorLabels: EDITOR_LABELS_AR }
            : {})}
          extensions={EXTENSIONS}
          header={
            <header className='editor-bar'>
              <Link className='editor-back' href={rtl ? '/ar' : '/'}>
                <Mark size={18} />
                <span>{t.editorPage.back}</span>
              </Link>
              <p className='editor-demo'>{t.editorPage.demo}</p>
            </header>
          }
          fileName={t.editorPage.file}
          exportFileName='checkout'
          exporters={exporters}
          textView={<TextView title={t.editorPage.textTitle} />}
        >
          <ForChecks />
        </Editor>
      </main>
    </div>
  );
}
