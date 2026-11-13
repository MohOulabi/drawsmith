import type { DiagramDoc } from '@drawsmith/core';
import { toMermaid } from '@drawsmith/core/mermaid/write';
import { pngFormat } from '@drawsmith/export/browser';
import {
  useDiagramStore,
  useDoc,
  useEditorSession,
  useHistory,
} from '@drawsmith/react/edit';
import * as React from 'react';
import { EditorContextMenu } from '@/components/editor/context-menu';
import { Editor } from '@/components/editor/editor';
import { EditorShell } from '@/components/editor/editor-shell';
import {
  ElementList,
  type ElementRowState,
} from '@/components/editor/element-list';
import { EDITOR_AR } from '@/components/editor/engine-labels-ar';
import type { ExportFormat } from '@/components/editor/export-dialog';
import { HistoryList } from '@/components/editor/history-list';
import { EDITOR_LABELS_AR } from '@/components/editor/labels';
import { type ShapeItemState, ToolRail } from '@/components/editor/tool-rail';
import { CheckIcon } from '@/components/icons/check';
import { Button } from '@/components/ui/button';
import { ContextMenuItem } from '@/components/ui/context-menu';
import type { Lang } from '../copy';
import { Mark } from '../mark';
import { largeDoc, sampleDoc } from './sample';

/** The page's own words, which the editor does not say. */
const WORDS = {
  en: {
    title: 'Lineweight editor',
    host: 'Ops console',
    crumbs: ['Runbooks', 'Checkout incident'],
    hostNote: 'The host’s own header',
    share: 'Share runbook',
    generated: 'Generated',
    edited: 'edited by you',
    accept: 'Accept diagram',
    textTitle: 'The diagram as Mermaid',
    png: 'PNG picture',
    loading: 'Reading 2,000 services…',
  },
  ar: {
    title: 'محرّر Lineweight',
    host: 'لوحة العمليات',
    crumbs: ['أدلة التشغيل', 'حادثة الدفع'],
    hostNote: 'ترويسة التطبيق المضيف',
    share: 'مشاركة الدليل',
    generated: 'مولَّد',
    edited: 'عدّلته أنت',
    accept: 'اعتماد المخطط',
    textTitle: 'المخطط بصيغة Mermaid',
    png: 'صورة PNG',
    loading: 'تُقرأ ٢٬٠٠٠ خدمة…',
  },
} as const;

type Words = (typeof WORDS)[Lang];

/** Reads the language from the address; the theme is set on the page
 *  before it paints, from the same address. */
function langOf(): Lang {
  return new URLSearchParams(location.search).get('lang') === 'ar'
    ? 'ar'
    : 'en';
}

/** The host application's own header, in its own look: a stand-in for
 *  whatever a product puts above the editor. */
function HostHeader({ w }: { w: Words }): React.JSX.Element {
  return (
    <header className='flex h-12 shrink-0 items-center gap-3.5 border-b border-[#dfe5ec] bg-white px-4 font-[system-ui] text-[14px] text-[#0f2236] dark:border-[#1f3248] dark:bg-[#0c1826] dark:text-[#e6eef7]'>
      <span
        aria-hidden='true'
        className='grid size-[26px] place-items-center rounded-[8px] bg-[#1f6fb2] text-[13px] font-bold text-white'
      >
        O
      </span>
      <nav aria-label={w.host} className='flex min-w-0 gap-2 font-semibold'>
        <span className='text-[#40556b] dark:text-[#9db1c6]'>{w.host}</span>
        {w.crumbs.map(c => (
          <React.Fragment key={c}>
            <span aria-hidden='true' className='text-[#40556b]'>
              /
            </span>
            <span className='truncate'>{c}</span>
          </React.Fragment>
        ))}
      </nav>
      <span className='hidden rounded-[6px] border border-dashed border-[#9fb2c6] px-1.5 py-0.5 text-[11px] text-[#40556b] lg:inline dark:border-[#3a5470] dark:text-[#9db1c6]'>
        {w.hostNote}
      </span>
      <span className='flex-1' />
      <button
        type='button'
        className='cursor-pointer rounded-[8px] bg-[#1f6fb2] px-3.5 py-[9px] text-[13px] leading-none font-semibold text-white hover:bg-[#185d96]'
      >
        {w.share}
      </button>
    </header>
  );
}

/** The document's state: generated, and edited once anything can be
 *  undone. */
function DocState({ w }: { w: Words }): React.JSX.Element {
  const { canUndo } = useHistory();
  return (
    <>
      {w.generated}
      {canUndo ? (
        <>
          {' · '}
          <b className='font-semibold text-ink'>{w.edited}</b>
        </>
      ) : null}
    </>
  );
}

/** The diagram as Mermaid text, written from the document as it is now. */
function TextView({ w }: { w: Words }): React.JSX.Element {
  const { doc } = useDoc();
  const text = React.useMemo(() => toMermaid(doc).text, [doc]);
  return (
    <div className='flex min-h-0 flex-1 flex-col'>
      <h2 className='border-b border-rule px-4 py-2.5 text-meta font-semibold'>
        {w.textTitle}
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

/** What the page's checks read: the store and the canvas's session. */
declare global {
  interface Window {
    lineweightEditor?: {
      store: ReturnType<typeof useDiagramStore>;
      session: () => ReturnType<typeof useEditorSession>;
    };
  }
}

/** Hands the page's checks the store and the session, as a host's own
 *  part inside the editor would reach them. */
function ForChecks(): null {
  const store = useDiagramStore();
  const session = useEditorSession();
  const now = React.useRef(session);
  now.current = session;
  React.useEffect(() => {
    window.lineweightEditor = { store, session: () => now.current };
  }, [store]);
  return null;
}

/** The diagram the address asks for: `?sample=large` is the 2,000
 *  services of the stress corpus, read when asked for. */
function useSample(lang: Lang): DiagramDoc | null {
  const large = React.useMemo(
    () => new URLSearchParams(location.search).get('sample') === 'large',
    []
  );
  const [doc, setDoc] = React.useState<DiagramDoc | null>(() =>
    large ? null : sampleDoc(lang)
  );
  React.useEffect(() => {
    if (large) largeDoc().then(setDoc);
  }, [large]);
  return doc;
}

/* With `?hooks`, the parts a host restyles and extends without copying
   them: its own rows in the element and history lists, its own drawing of
   the shapes, and a row of its own in the context menu. */

function ownElementRow(
  item: { name: string },
  state: ElementRowState
): React.ReactNode {
  return (
    <span data-host='element-row'>
      {state.selected ? '● ' : ''}
      {item.name}
    </span>
  );
}

function ownHistoryRow(row: { title: string }): React.ReactNode {
  return <span data-host='history-row'>{row.title}</span>;
}

function ownShape(
  shape: { name: string; label: string },
  state: ShapeItemState
): React.ReactNode {
  return (
    <span data-host='shape' data-armed={state.armed ? '' : undefined}>
      {state.place === 'rail' ? shape.name.slice(0, 2) : shape.label}
    </span>
  );
}

const HOOKS = {
  elementList: (
    <ElementList
      className='min-h-[120px] flex-[3_1_0]'
      rowClassName='host-row'
      renderRow={ownElementRow}
    />
  ),
  historyList: (
    <HistoryList
      className='min-h-[96px] flex-[2_1_0] border-t border-rule'
      rowClassName='host-step'
      renderRow={ownHistoryRow}
    />
  ),
  toolRail: <ToolRail renderShape={ownShape} />,
  contextMenu: (
    <EditorContextMenu
      extraRows={request => (
        <ContextMenuItem data-host='menu-row'>
          {request.selection.length}
        </ContextMenuItem>
      )}
    />
  ),
};

/** The editor page: the whole editor round the sample, in the theme and
 *  language the address asks for, with the host's PNG format beside the
 *  editor's own; `?bare` is the shell with no slot filled, and `?hooks`
 *  the editor with the host's own rows and shapes. */
export function EditorPage(): React.JSX.Element {
  const lang = React.useMemo(langOf, []);
  const w = WORDS[lang];
  const rtl = lang === 'ar';
  const doc = useSample(lang);
  const formats = React.useCallback(
    (defaults: readonly ExportFormat[]): readonly ExportFormat[] => [
      ...defaults,
      pngFormat({ label: w.png, scale: 2 }),
    ],
    [w]
  );
  // `?bare` shows the shell with no slot filled, as a host gets it first.
  const bare = React.useMemo(
    () => new URLSearchParams(location.search).has('bare'),
    []
  );
  const hooks = React.useMemo(
    () => new URLSearchParams(location.search).has('hooks'),
    []
  );
  const words = rtl
    ? { labels: EDITOR_AR, editorLabels: EDITOR_LABELS_AR }
    : {};
  if (!doc)
    return (
      <main className='grid h-dvh place-items-center text-ui text-ink-soft'>
        <h1 className='sr-only'>{w.title}</h1>
        <p role='status'>{w.loading}</p>
      </main>
    );
  if (bare)
    return (
      <main className='flex h-dvh flex-col'>
        <h1 className='sr-only'>{w.title}</h1>
        <EditorShell defaultDoc={doc} dir={rtl ? 'rtl' : 'ltr'} {...words}>
          <ForChecks />
        </EditorShell>
      </main>
    );
  return (
    <main className='flex h-dvh flex-col'>
      <h1 className='sr-only'>{w.title}</h1>
      <Editor
        defaultDoc={doc}
        dir={rtl ? 'rtl' : 'ltr'}
        {...words}
        {...(hooks ? HOOKS : {})}
        header={<HostHeader w={w} />}
        mark={<Mark size={20} />}
        fileName='checkout-flow.mmd'
        fileState={<DocState w={w} />}
        exportFileName='checkout-flow'
        exportFormats={formats}
        textView={<TextView w={w} />}
        primaryAction={
          <Button size='sm'>
            <CheckIcon />
            {w.accept}
          </Button>
        }
      >
        <ForChecks />
      </Editor>
    </main>
  );
}
