import {
  DEFAULT_CORNERS,
  type DiagramDoc,
  type HexColor,
  type IconSet,
  type ShapeDefinition,
} from '@drawsmith/core';
import * as edit from '@drawsmith/core/edit';
import type { DiagramFile } from '@drawsmith/core/file';
import { toMermaid } from '@drawsmith/core/mermaid/write';
import { combineIcons } from '@drawsmith/core/svg';
import { createTheme, type Theme } from '@drawsmith/core/theme';
import { pngExporter } from '@drawsmith/export/browser';
import {
  PDF_PAPER_WORDS,
  PDF_PAPER_WORDS_AR,
  pdfExporter,
} from '@drawsmith/export/pdf';
import { builtinIconSet } from '@drawsmith/icons/all';
import { svgIconSet } from '@drawsmith/icons/svg';
import {
  Canvas,
  connectedCopy,
  type EditorExtension,
  type KeyBinding,
  removeBinding,
  useDiagramStore,
  useDoc,
  useEditorSession,
  useHistory,
} from '@drawsmith/react/edit';
import * as React from 'react';
import type { ColorPickerProps } from '@/components/editor/colour-field';
import { EditorContextMenu } from '@/components/editor/context-menu';
import { DEFAULT_TEMPLATES_AR } from '@/components/editor/default-templates';
import { DRAWIO_BINDINGS } from '@/components/editor/drawio-bindings';
import { Editor, type EditorProps } from '@/components/editor/editor';
import {
  EditorShell,
  NEXT_REGION_ACTION,
  PREVIOUS_REGION_ACTION,
} from '@/components/editor/editor-shell';
import {
  ElementList,
  type ElementRowState,
} from '@/components/editor/element-list';
import { EDITOR_AR } from '@/components/editor/engine-labels-ar';
import {
  defaultExporters,
  type ExportContext,
  type Exporter,
  type ExportSettings,
} from '@/components/editor/export-dialog';
import { HistoryList } from '@/components/editor/history-list';
import { EDITOR_LABELS } from '@/components/editor/labels';
import { EDITOR_LABELS_AR } from '@/components/editor/labels-ar';
import type { EditorTemplate } from '@/components/editor/template-dialog';
import { type ShapeItemState, ToolRail } from '@/components/editor/tool-rail';
import { CheckIcon } from '@/components/icons/check';
import { Button } from '@/components/ui/button';
import { ContextMenuItem } from '@/components/ui/context-menu';
import { LINEWEIGHT_THEME } from '@/lib/lineweight-theme';
import type { Lang } from '../copy';
import { Logo } from '../logo';
import { EDITOR_FONTS } from './fonts/set';
import { OwnExport } from './own-export';
import { pagesFile } from './pages-file';
import { largeDoc, sampleDoc } from './sample';
import { TIMELINE, TIMELINE_DOC } from './timeline';

/** With `?icons=sets`, the built-in icons and a set of the host's own with
 *  three thousand icons, each a square at a place of its own, so the icon
 *  picker is seen with a second set and with far more icons than fit. */
function hostIcons(): IconSet {
  const files: Record<string, string> = {};
  for (let i = 0; i < 3000; i++) {
    const x = 2 + (i % 15);
    const y = 2 + (Math.floor(i / 15) % 15);
    files[`tile-${String(i).padStart(4, '0')}`] =
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><rect x="${x}" y="${y}" width="6" height="6"/></svg>`;
  }
  return combineIcons([
    builtinIconSet,
    svgIconSet(files, { prefix: 'grid', label: 'Tiles' }),
  ]);
}

/* With `?marks`, Lineweight's theme with a style for the mark `flagged`,
   which the checks set on elements to draw a live state. */
const MARKED_THEME = createTheme(
  { marks: { flagged: { color: 'rose', strokeWidth: 2.4, dash: true } } },
  LINEWEIGHT_THEME
);

/* With `?palette`, a host's theme whose palette is its own in both modes,
   with names of its own, and a second such theme the checks swap in while
   the editor runs (`window.lineweightPalette(1)`), so the colour swatches
   are seen to follow the editor's theme. */
const PALETTE_THEMES: readonly Theme[] = [
  createTheme(
    {
      light: {
        palette: {
          slate: '#5b6470',
          rose: '#c0265e',
          amber: '#b35c00',
          emerald: '#1f7a3a',
          teal: '#00707a',
          sky: '#1f5fbf',
          indigo: '#3b2fa0',
          violet: '#8a2fb0',
        },
      },
      dark: {
        palette: {
          slate: '#a9b2bd',
          rose: '#ff7aa8',
          amber: '#ffb15c',
          emerald: '#6fdc8c',
          teal: '#5fd6df',
          sky: '#7fb0ff',
          indigo: '#a59bff',
          violet: '#d68bff',
        },
      },
      paletteNames: { rose: 'Brand red', sky: 'Brand blue' },
    },
    LINEWEIGHT_THEME
  ),
  createTheme(
    {
      light: { palette: { rose: '#7a1030', sky: '#0b3d6b' } },
      dark: { palette: { rose: '#ffb3c8', sky: '#b8d6ff' } },
      paletteNames: { rose: 'Wine', sky: 'Navy' },
    },
    LINEWEIGHT_THEME
  ),
];

/** With `?format`, an exporter of the host's own that takes every picture
 *  choice and two inputs of its own, and writes what it was given, for the
 *  checks to read. */
const HOST_EXPORTER: Exporter = {
  id: 'host',
  label: 'Host notes',
  extension: 'json',
  type: 'application/json',
  options: ['background', 'colors', 'scale', 'marks'],
  maxPixels: 40_000_000,
  inputs: [
    {
      type: 'choice',
      id: 'detail',
      label: 'Detail',
      choices: [
        { value: 'short', label: 'Short' },
        { value: 'full', label: 'Full' },
      ],
      initial: 'full',
    },
    {
      type: 'choice',
      id: 'order',
      label: 'Order',
      choices: ['drawn', 'name', 'kind', 'size', 'place'].map(value => ({
        value,
        label: `By ${value}`,
      })),
      // Worked out from what is exported.
      initial: context => (context.doc.nodes.length > 1 ? 'name' : 'drawn'),
    },
  ],
  create: (context: ExportContext) =>
    `${JSON.stringify({
      inputs: context.inputs,
      background: context.background,
      colorMode: context.colorMode,
      scale: context.scale,
      viewBox: context.scene?.viewBox ?? null,
      items: context.scene?.items.length ?? 0,
      marked: JSON.stringify(context.scene ?? null).includes(
        '--drawsmith-rose'
      ),
      sameScene:
        JSON.stringify(context.session?.getScene()) ===
        JSON.stringify(context.scene),
    })}\n`,
};

/** With `?shapes`, a shape of the host's own, which stands in as a
 *  stadium where a format cannot draw it, for the checks to export. */
const HOST_SHAPES: ShapeDefinition[] = [
  {
    name: 'custom:service',
    size: { w: 160, h: 64 },
    outline: (w, h, _node, c = DEFAULT_CORNERS) => {
      const r = Math.min(c.round, h / 2);
      return `M${r} 0H${w - r}A${r} ${r} 0 0 1 ${w} ${r}V${h - r}A${r} ${r} 0 0 1 ${w - r} ${h}H${r}A${r} ${r} 0 0 1 0 ${h - r}V${r}A${r} ${r} 0 0 1 ${r} 0Z`;
    },
    parts: (w, h) => [{ type: 'line', x1: 0, y1: h - 10, x2: w, y2: h - 10 }],
    standIn: 'stadium',
  },
];

/** The page's own words, which the editor does not say. */
/** A click on a node's connection point adds a connected copy of it, in
 *  every editor on the page. One array, so no editor sees a changed list. */
const EXTENSIONS: readonly EditorExtension[] = [connectedCopy];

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
    pdf: 'PDF document',
    paper: PDF_PAPER_WORDS,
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
    pdf: 'مستند PDF',
    paper: PDF_PAPER_WORDS_AR,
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

/** What the page's checks read of one editor: the store and the canvas's
 *  session. */
interface EditorForChecks {
  store: ReturnType<typeof useDiagramStore>;
  session: () => ReturnType<typeof useEditorSession>;
}

/** What the page's checks read: the first editor, and with `?two` each
 *  editor in turn; with `?controlled`, the document the page holds. */
declare global {
  interface Window {
    lineweightEditor?: EditorForChecks;
    lineweightEditors?: EditorForChecks[];
    /** With `?palette`, puts the page's nth palette theme on the editor. */
    lineweightPalette?: (index: number) => void;
    /** With `?pages`, the file the editor last reported and how many it
     *  reported. */
    lineweightPages?: {
      file(): DiagramFile | null;
      reported(): number;
    };
    /** Each file the editor's `onExported` was told left, in short. */
    lineweightExported?: {
      exporter: string;
      scope: string;
      inputs: Record<string, unknown>;
      choices: Record<string, unknown>;
      everyPage: boolean;
      text: string | null;
    }[];
    lineweightHost?: {
      /** The document as the page last passed it to the editor. */
      doc(): DiagramDoc;
      /** How many documents the editor has reported. */
      reported(): number;
      /** The editing entry, so a check can run the same edits on a store
       *  of its own beside the editor's. */
      edit: typeof edit;
    };
  }
}

/** Hands the page's checks the store and the session, as a host's own
 *  part inside the editor would reach them. */
function ForChecks({ index = 0 }: { index?: number }): null {
  const store = useDiagramStore();
  const session = useEditorSession();
  const now = React.useRef(session);
  now.current = session;
  React.useEffect(() => {
    const mine = { store, session: () => now.current };
    window.lineweightEditors ??= [];
    window.lineweightEditors[index] = mine;
    if (index === 0) window.lineweightEditor = mine;
  }, [store, index]);
  return null;
}

/* The pages a host's own choices are checked on: `?picker` gives the
   inspector the host's colour picker, `?keys` moves between regions with
   F8 in place of F6, `?two` puts two editors on the page, and
   `?controlled` keeps the document in the page's own state. */

/** A host's colour picker: the browser's own, for any colour. */
function HostPicker({
  value,
  onChange,
  label,
}: ColorPickerProps): React.JSX.Element {
  const hex =
    typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value)
      ? value
      : '#000000';
  return (
    <input
      type='color'
      data-host='picker'
      aria-label={label}
      value={hex}
      onChange={e => onChange(e.currentTarget.value as HexColor)}
      className='h-7 w-9 cursor-pointer rounded-soft border border-rule-strong bg-ground-raised'
    />
  );
}

/** The host's keys: F8 and Shift+F8 move between regions, so the shell
 *  binds nothing of its own to F6. */
/** The defaults with draw.io's keys after them, for `?drawio`. */
function withDrawio(defaults: readonly KeyBinding[]): readonly KeyBinding[] {
  return [...defaults, ...DRAWIO_BINDINGS];
}

function hostKeys(defaults: readonly KeyBinding[]): readonly KeyBinding[] {
  return [
    ...defaults,
    { keys: 'F8', action: { type: 'host', name: NEXT_REGION_ACTION } },
    {
      keys: 'Shift+F8',
      action: { type: 'host', name: PREVIOUS_REGION_ACTION },
    },
  ];
}

/** The editor over a document the page keeps: each change reported is
 *  passed back as `doc`. */
function Controlled({
  initial,
  children,
  ...props
}: Omit<EditorProps, 'doc' | 'defaultDoc' | 'onChange'> & {
  initial: DiagramDoc;
}): React.JSX.Element {
  const [doc, setDoc] = React.useState(initial);
  const held = React.useRef(doc);
  held.current = doc;
  const count = React.useRef(0);
  React.useEffect(() => {
    window.lineweightHost = {
      doc: () => held.current,
      reported: () => count.current,
      edit,
    };
  }, []);
  return (
    <Editor
      {...props}
      doc={doc}
      onChange={next => {
        count.current++;
        setDoc(next);
      }}
    >
      {children}
    </Editor>
  );
}

/** The editor over a file of pages, which reports each change to the
 *  page's checks. */
function PagesEditor({
  kind,
  lang,
  children,
  ...props
}: Omit<EditorProps, 'file' | 'defaultFile' | 'onFileChange'> & {
  kind: string;
  lang: Lang;
}): React.JSX.Element {
  const [file] = React.useState(() => {
    const three = pagesFile(lang);
    if (kind !== 'twenty') return three;
    return {
      ...three,
      pages: Array.from({ length: 20 }, (_, i) => ({
        ...(three.pages[i % 3] as DiagramFile['pages'][number]),
        id: `page:${i + 1}`,
        ...(i < 3
          ? {}
          : {
              name: `${(three.pages[i % 3]?.name ?? '').slice(0, 12)} ${i + 1}`,
            }),
      })),
    };
  });
  const last = React.useRef<DiagramFile | null>(null);
  const count = React.useRef(0);
  React.useEffect(() => {
    window.lineweightPages = {
      file: () => last.current,
      reported: () => count.current,
    };
  }, []);
  return (
    <Editor
      {...props}
      defaultFile={file}
      readOnly={kind === 'readonly'}
      onFileChange={next => {
        count.current++;
        last.current = next;
      }}
    >
      {children}
    </Editor>
  );
}

/** The diagram the address asks for: `?sample=large` is the 2,000
 *  services of the stress corpus, read when asked for. */
function useSample(lang: Lang): DiagramDoc | null {
  const asked = React.useMemo(
    () => new URLSearchParams(location.search).get('sample'),
    []
  );
  const large = asked === 'large';
  // `?sample=empty` starts with nothing drawn.
  const [doc, setDoc] = React.useState<DiagramDoc | null>(() =>
    large
      ? null
      : asked === 'empty'
        ? { version: 1, nodes: [], edges: [] }
        : sampleDoc(lang)
  );
  React.useEffect(() => {
    if (large) largeDoc().then(setDoc);
  }, [large]);
  return doc;
}

/* With `?templates=host`, two starting points of the host's own: a small
   pipeline, and a sequence diagram, which can only replace the diagram. */
const HOST_TEMPLATES: readonly EditorTemplate[] = [
  {
    id: 'pipeline',
    name: 'Pipeline',
    description: 'Three stages, one after the other.',
    doc: {
      version: 1,
      direction: 'LR',
      nodes: [
        { id: 'build', label: 'Build' },
        { id: 'test', label: 'Test' },
        { id: 'ship', label: 'Ship' },
      ],
      edges: [
        { id: 'p1', from: 'build', to: 'test' },
        { id: 'p2', from: 'test', to: 'ship' },
      ],
    },
  },
  {
    id: 'handshake',
    name: 'Handshake',
    description: 'Two parts greeting each other.',
    doc: {
      version: 1,
      kind: 'sequence',
      nodes: [
        { id: 'a', label: 'Caller', shape: 'lifeline' },
        { id: 'b', label: 'Answerer', shape: 'lifeline' },
      ],
      edges: [
        { id: 'h1', from: 'a', to: 'b', label: 'Hello', variant: 'message' },
      ],
    },
  },
];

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

function ownHistoryRow(row: { label: string }): React.ReactNode {
  return <span data-host='history-row'>{row.label}</span>;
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

/** Notes each file the editor says left, for the checks. */
const recordExported: EditorProps['onExported'] = made => {
  window.lineweightExported ??= [];
  window.lineweightExported.push({
    exporter: made.exporter,
    scope: made.scope,
    inputs: { ...made.inputs },
    choices: { ...made.choices },
    everyPage: made.everyPage,
    text: typeof made.content === 'string' ? made.content : null,
  });
};

/** Where `?keepexport` keeps the export dialog's settings: the page's own
 *  storage for the tab, as a host keeps a person's choices. */
const EXPORT_SETTINGS_KEY = 'lineweight-export-settings';

/** The export settings `?keepexport` kept, or none. */
function keptExportSettings(): ExportSettings | undefined {
  const text = sessionStorage.getItem(EXPORT_SETTINGS_KEY);
  return text ? (JSON.parse(text) as ExportSettings) : undefined;
}

/** The kinds `?kind` gives the editor. */
const TIMELINE_KINDS = [TIMELINE];

/** The timeline's plus drawn the page's own way, for `?kind=own`: a
 *  square with a cross, where the library draws a disc, in the group
 *  the library places and keeps the same size on screen. It is pressed
 *  as the library's is. Every other handle keeps its look. */
const OWN_HANDLES = (
  <Canvas.KindHandles>
    {handle =>
      handle.name === 'addEvent' ? (
        <g data-own-plus=''>
          <rect
            x={-9}
            y={-9}
            width={18}
            height={18}
            rx={3}
            fill='var(--primary)'
          />
          <path
            d='M-4.5 0H4.5M0 -4.5V4.5'
            stroke='var(--primary-foreground)'
            strokeWidth={1.75}
            strokeLinecap='round'
          />
        </g>
      ) : (
        handle.default
      )
    }
  </Canvas.KindHandles>
);

/** The editor page: the whole editor round the sample, in the theme and
 *  language the address asks for, with the host's PNG exporter beside the
 *  editor's own; `?bare` is the shell with no slot filled, `?hooks` the
 *  editor with the host's own rows and shapes, `?readonly` the editor
 *  read-only, where nothing a person does changes the diagram, `?marks`
 *  a theme with a style for a live state, `?palette` a theme with a
 *  palette of its own, and `?format` an exporter of the
 *  host's own beside PNG, `?shapes` a shape of the host's own, and
 *  `?nofind` the editor with Mod+F unbound, `?bar` with the selection
 *  bar, `?cards` with the hover card, and `?icons=sets` or `?icons=none`
 *  with a host's own icon sets or none, `?sample=empty` with nothing
 *  drawn, and `?templates=host` or `?templates=none` with a host's own
 *  templates or none, `?nolists` and `?nopanels` without the lists
 *  column or the inspector, and `?plain` with a bar of only the name and
 *  state the host gives, and `?kind` with a kind of the page's own, a
 *  timeline, whose plus `?kind=own` draws the page's own way;
 *  `?ownexport` with an export panel of the page's own on `useExport`,
 *  `?refuse=<format>` with `onExport` refusing that format, and
 *  `?keepexport` with the export dialog's settings kept by the page. */
export function EditorPage(): React.JSX.Element {
  const lang = React.useMemo(langOf, []);
  const w = WORDS[lang];
  const rtl = lang === 'ar';
  const doc = useSample(lang);
  const {
    hostExporter,
    marked,
    hostShapes,
    palette,
    ownExport,
    refuse,
    keepExport,
  } = React.useMemo(() => {
    const q = new URLSearchParams(location.search);
    return {
      hostExporter: q.has('format'),
      marked: q.has('marks'),
      hostShapes: q.has('shapes'),
      palette: q.has('palette'),
      // `?ownexport`: the host's own export panel in place of the dialog.
      ownExport: q.has('ownexport'),
      // `?refuse=<format>`: `onExport` lets nothing out to that format.
      refuse: q.get('refuse'),
      // `?keepexport`: the dialog's settings kept by the page.
      keepExport: q.has('keepexport'),
    };
  }, []);
  const [ownOpen, setOwnOpen] = React.useState(false);
  const [exportSettings, setExportSettings] = React.useState(() =>
    keepExport ? keptExportSettings() : undefined
  );
  const keep = React.useCallback((next: ExportSettings) => {
    sessionStorage.setItem(EXPORT_SETTINGS_KEY, JSON.stringify(next));
    setExportSettings(next);
  }, []);
  const onExport = React.useMemo((): EditorProps['onExport'] => {
    if (refuse === null) return undefined;
    return event => (event.format === refuse ? false : event.doc);
  }, [refuse]);
  const [paletteIndex, setPaletteIndex] = React.useState(0);
  React.useEffect(() => {
    if (!palette) return;
    window.lineweightPalette = setPaletteIndex;
    return () => {
      delete window.lineweightPalette;
    };
  }, [palette]);
  const exporters = React.useCallback(
    (defaults: readonly Exporter[]): readonly Exporter[] => [
      ...defaults,
      pngExporter({ label: w.png }),
      pdfExporter({ label: w.pdf, paperWords: w.paper }),
      ...(hostExporter ? [HOST_EXPORTER] : []),
    ],
    [w, hostExporter]
  );
  // The host's own panel offers the editor's formats and the host's.
  const ownExporters = React.useMemo(
    () => exporters(defaultExporters(EDITOR_LABELS)),
    [exporters]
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
  const host = React.useMemo(() => {
    const q = new URLSearchParams(location.search);
    return {
      picker: q.has('picker'),
      keys: q.has('keys'),
      nofind: q.has('nofind'),
      two: q.has('two'),
      controlled: q.has('controlled'),
      kind: q.has('kind'),
      ownHandles: q.get('kind') === 'own',
      // `?shortcuts=off`: the editor with no shortcuts dialog.
      noShortcuts: q.get('shortcuts') === 'off',
    };
  }, []);
  const readOnly = React.useMemo(
    () => new URLSearchParams(location.search).has('readonly'),
    []
  );
  // `?pages` opens a file of three pages that link to each other,
  // `?pages=twenty` one of twenty, and `?pages=readonly` the three read
  // only.
  const pagesAsked = React.useMemo(
    () => new URLSearchParams(location.search).get('pages'),
    []
  );
  // `?icons=sets` adds a large set of the host's own to the built-in
  // icons, and `?icons=none` gives the editor no icon set at all.
  const icons = React.useMemo((): Pick<EditorProps, 'icons'> => {
    const asked = new URLSearchParams(location.search).get('icons');
    return asked === 'sets'
      ? { icons: hostIcons() }
      : asked === 'none'
        ? { icons: null }
        : {};
  }, []);
  // `?nodouble` turns off placing by a double click, and `?doubletext`
  // makes it start a text element.
  const onDouble = React.useMemo((): EditorProps['placeOnDoubleClick'] => {
    const q = new URLSearchParams(location.search);
    return q.has('nodouble') ? false : q.has('doubletext') ? 'text' : true;
  }, []);
  // `?bar` turns on the bars that float by the selection and by an open
  // text field, `?cards` the card beside the element under the pointer,
  // `?nomarks` draws no hairline and chip round a region, and
  // `?nosequencebuttons` shows no plus buttons by a lifeline or message,
  // and `?readable=<n>` opens the drawing with labels no smaller than n
  // pixels.
  const floating = React.useMemo(() => {
    const q = new URLSearchParams(location.search);
    const readable = Number(q.get('readable'));
    return {
      ...(readable > 0 ? { readableFit: readable } : {}),
      selectionBar: q.has('bar'),
      textBar: q.has('bar'),
      hoverCard: q.has('cards'),
      ...(q.has('nosequencebuttons') ? { sequenceButtons: false } : {}),
      ...(q.has('nomarks') ? { overlays: { regions: false } } : {}),
    };
  }, []);
  // `?nolists` and `?nopanels` leave out the lists column and the
  // inspector, and `?plain` the host's header, logo, text view and main
  // action, as a host that gives only a name and a state has the bar.
  const { columns, plain } = React.useMemo(() => {
    const q = new URLSearchParams(location.search);
    const columns: Pick<EditorProps, 'lists' | 'panels'> = {
      ...(q.has('nolists') ? { lists: false } : {}),
      ...(q.has('nopanels') ? { panels: false } : {}),
    };
    return { columns, plain: q.has('plain') };
  }, []);
  // `?drawio` adds draw.io's keys, which the registry leaves off.
  const drawio = React.useMemo(
    () => new URLSearchParams(location.search).has('drawio'),
    []
  );
  // `?templates=host` gives the host's own templates, `?templates=none`
  // none; otherwise the defaults, in the page's language.
  const templates = React.useMemo((): Pick<EditorProps, 'templates'> => {
    const asked = new URLSearchParams(location.search).get('templates');
    return asked === 'host'
      ? { templates: HOST_TEMPLATES }
      : asked === 'none'
        ? { templates: null }
        : rtl
          ? { templates: DEFAULT_TEMPLATES_AR }
          : {};
  }, [rtl]);
  // The page's fonts reach every editor on it, so its font field offers
  // a serif and a monospace family as well as the bundled one.
  const words = {
    fontSet: EDITOR_FONTS,
    ...(rtl ? { labels: EDITOR_AR, editorLabels: EDITOR_LABELS_AR } : {}),
  };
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
  if (host.two)
    return (
      <main className='flex h-dvh flex-col'>
        <h1 className='sr-only'>{w.title}</h1>
        {[0, 1].map(index => (
          <section
            key={index}
            data-host='editor'
            aria-label={`${w.title} ${index + 1}`}
            className='flex min-h-0 flex-1 flex-col border-b border-rule'
          >
            <Editor
              defaultDoc={doc}
              dir={rtl ? 'rtl' : 'ltr'}
              extensions={EXTENSIONS}
              {...words}
            >
              <ForChecks index={index} />
            </Editor>
          </section>
        ))}
      </main>
    );
  if (host.controlled)
    return (
      <main className='flex h-dvh flex-col'>
        <h1 className='sr-only'>{w.title}</h1>
        <Controlled
          initial={doc}
          dir={rtl ? 'rtl' : 'ltr'}
          extensions={EXTENSIONS}
          {...words}
        >
          <ForChecks />
        </Controlled>
      </main>
    );
  if (pagesAsked !== null)
    return (
      <main className='flex h-dvh flex-col'>
        <h1 className='sr-only'>{w.title}</h1>
        <PagesEditor
          kind={pagesAsked}
          lang={lang}
          dir={rtl ? 'rtl' : 'ltr'}
          extensions={EXTENSIONS}
          exporters={exporters}
          exportFileName='checkout-flow'
          fileName='checkout-flow.drawsmith'
          {...words}
        >
          <ForChecks />
        </PagesEditor>
      </main>
    );
  if (host.kind)
    return (
      <main className='flex h-dvh flex-col'>
        <h1 className='sr-only'>{w.title}</h1>
        <Editor
          defaultDoc={TIMELINE_DOC}
          dir={rtl ? 'rtl' : 'ltr'}
          kinds={TIMELINE_KINDS}
          {...(host.ownHandles ? { canvasChildren: OWN_HANDLES } : {})}
          {...words}
        >
          <ForChecks />
        </Editor>
      </main>
    );
  if (host.picker || host.keys || host.nofind)
    return (
      <main className='flex h-dvh flex-col'>
        <h1 className='sr-only'>{w.title}</h1>
        <Editor
          defaultDoc={doc}
          dir={rtl ? 'rtl' : 'ltr'}
          extensions={EXTENSIONS}
          {...words}
          {...(host.picker ? { colorPicker: HostPicker } : {})}
          {...(host.keys ? { bindings: hostKeys } : {})}
          {...(host.nofind
            ? {
                bindings: (defaults: readonly KeyBinding[]) =>
                  removeBinding(defaults, 'find'),
              }
            : {})}
        >
          <ForChecks />
        </Editor>
      </main>
    );
  return (
    <main className='flex h-dvh flex-col'>
      <h1 className='sr-only'>{w.title}</h1>
      <Editor
        defaultDoc={doc}
        dir={rtl ? 'rtl' : 'ltr'}
        extensions={EXTENSIONS}
        {...words}
        {...(hooks ? HOOKS : {})}
        {...(marked ? { theme: MARKED_THEME } : {})}
        {...(palette ? { theme: PALETTE_THEMES[paletteIndex] } : {})}
        {...(drawio ? { bindings: withDrawio } : {})}
        {...(hostShapes ? { shapes: HOST_SHAPES } : {})}
        readOnly={readOnly}
        placeOnDoubleClick={onDouble}
        {...icons}
        {...templates}
        {...floating}
        {...columns}
        {...(plain
          ? {}
          : {
              header: <HostHeader w={w} />,
              logo: <Logo size={20} />,
              textView: <TextView w={w} />,
              primaryAction: (
                <Button size='sm'>
                  <CheckIcon />
                  {w.accept}
                </Button>
              ),
            })}
        fileName='checkout-flow.mmd'
        fileState={<DocState w={w} />}
        exportFileName='checkout-flow'
        exporters={exporters}
        onExported={recordExported}
        {...(onExport ? { onExport } : {})}
        {...(keepExport
          ? {
              onExportSettingsChange: keep,
              ...(exportSettings ? { exportSettings } : {}),
            }
          : {})}
        {...(ownExport ? { openExport: () => setOwnOpen(true) } : {})}
        {...(host.noShortcuts ? { shortcuts: false } : {})}
      >
        <ForChecks />
        {ownExport ? (
          <OwnExport
            exporters={ownExporters}
            open={ownOpen}
            onClose={() => setOwnOpen(false)}
          />
        ) : null}
      </Editor>
    </main>
  );
}
