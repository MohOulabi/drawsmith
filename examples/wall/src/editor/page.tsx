import type { Theme } from '@drawsmith/core/theme';
import { pngExporter } from '@drawsmith/export/browser';
import {
  PDF_PAPER_WORDS,
  PDF_PAPER_WORDS_AR,
  pdfExporter,
} from '@drawsmith/export/pdf';
import { useDiagramStore, useEditorSession } from '@drawsmith/react/edit';
import * as React from 'react';
import { DEFAULT_TEMPLATES_AR } from '@/components/editor/default-templates';
import { Editor } from '@/components/editor/editor';
import { EDITOR_AR } from '@/components/editor/engine-labels-ar';
import type { Exporter } from '@/components/editor/export-dialog';
import { EDITOR_LABELS_AR } from '@/components/editor/labels-ar';
import { CARDS, type Lang } from '../wall/cards';
import { frameId, wallDoc } from '../wall/documents';
import { WALL_FONTS } from '../wall/fonts';
import { isDark, LOOKS, type LookId, lookOf, luminance } from '../wall/looks';

const WORDS = {
  en: {
    title: 'Front end patterns, in the editor',
    back: 'The poster',
    look: 'Look',
    other: 'العربية',
    file: 'front-end-patterns.json',
    png: 'PNG picture',
    pdf: 'PDF document',
    paper: PDF_PAPER_WORDS,
  },
  ar: {
    title: 'أنماط الواجهات الأمامية في المحرر',
    back: 'الملصق',
    look: 'المظهر',
    other: 'English',
    file: 'front-end-patterns.json',
    png: 'صورة PNG',
    pdf: 'مستند PDF',
    paper: PDF_PAPER_WORDS_AR,
  },
} as const;

/** What the address asks for: `?card=`, `?look=` and `?lang=`. */
function fromAddress(): { card: number | null; look: LookId; lang: Lang } {
  const q = new URLSearchParams(location.search);
  const n = Number(q.get('card'));
  return {
    card: Number.isInteger(n) && n >= 1 && n <= CARDS.length ? n : null,
    look: lookOf(q.get('look')).id,
    lang: q.get('lang') === 'ar' ? 'ar' : 'en',
  };
}

/**
 * The editor's own tokens, read from the theme the wall is drawn in: the
 * registry's parts are drawn from Lineweight's `--lw-*` variables, so
 * setting them on the root restyles every part, the dialogs and menus
 * that open over the page included. The colour swatches need nothing
 * here: the editor paints them from the theme it is given.
 */
function tokensOf(theme: Theme): Record<string, string> {
  const c = theme.dark;
  const mix = (a: string, share: number, b: string) =>
    `color-mix(in oklab, ${a} ${share}%, ${b})`;
  const hand = c.selection;
  return {
    '--lw-ground': mix(c.background, 88, '#000'),
    '--lw-ground-raised': c.background,
    '--lw-ground-sunk': mix(c.background, 80, '#000'),
    '--lw-ground-float': c.background,
    '--lw-rule': mix(c.palette.slate, 40, c.background),
    '--lw-rule-strong': c.palette.slate,
    '--lw-ink': c.ink,
    '--lw-ink-soft': c.muted,
    '--lw-generated': c.edge,
    '--lw-generated-ink': c.palette.sky,
    '--lw-generated-fill': mix(c.palette.slate, 12, c.background),
    '--lw-hand': hand,
    '--lw-hand-ink': hand,
    '--lw-hand-wash': mix(hand, 18, c.background),
    '--lw-on-hand':
      Math.abs(luminance(hand) - luminance(c.background)) >
      Math.abs(luminance(hand) - luminance(c.ink))
        ? c.background
        : c.ink,
  };
}

/** Puts the look on the page's root: the mode Lineweight draws in and
 *  its tokens. */
function useLookOnRoot(theme: Theme): void {
  React.useLayoutEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-theme', isDark(theme) ? 'dark' : 'light');
    const tokens = tokensOf(theme);
    for (const [name, value] of Object.entries(tokens))
      root.style.setProperty(name, value);
  }, [theme]);
}

/** What the page's checks read: the editor's store and session. */
declare global {
  interface Window {
    wallEditor?: {
      store: ReturnType<typeof useDiagramStore>;
      session: () => ReturnType<typeof useEditorSession>;
    };
  }
}

/** Opens the editor on one card's frame, when the address names one,
 *  and hands the checks the store and the session. */
function Opening({ card }: { card: number | null }): null {
  const store = useDiagramStore();
  const session = useEditorSession();
  const now = React.useRef(session);
  now.current = session;
  React.useEffect(() => {
    window.wallEditor = { store, session: () => now.current };
  }, [store]);
  const done = React.useRef(false);
  React.useEffect(() => {
    if (card === null || done.current || !session) return;
    // The frame can be fitted once the wall is first drawn.
    const fitCard = (): boolean => {
      if (done.current || !session.getGeometry()?.groups?.length) return false;
      done.current = true;
      store.select([frameId(card - 1)]);
      // Once to bring it whole into view, again to fill the view with it.
      session.fitSelection();
      session.fitSelection();
      return true;
    };
    if (fitCard()) return;
    const stop = session.subscribe(() => {
      if (fitCard()) stop();
    });
    return stop;
  }, [card, session, store]);
  return null;
}

function HostBar({
  lang,
  look,
  onLook,
}: {
  lang: Lang;
  look: LookId;
  onLook: (look: LookId) => void;
}): React.JSX.Element {
  const w = WORDS[lang];
  const q = (l: Lang) => {
    const p = new URLSearchParams(location.search);
    if (l === 'ar') p.set('lang', 'ar');
    else p.delete('lang');
    if (look === LOOKS[0].id) p.delete('look');
    else p.set('look', look);
    const s = p.toString();
    return s ? `?${s}` : '';
  };
  const poster = new URLSearchParams();
  if (look !== LOOKS[0].id) poster.set('look', look);
  if (lang === 'ar') poster.set('lang', 'ar');
  return (
    <header className='flex h-11 shrink-0 items-center gap-3 border-b border-rule bg-ground-sunk px-4 text-ui text-ink'>
      <a
        href={`../${poster.toString() ? `?${poster}` : ''}`}
        className='font-semibold text-ink no-underline hover:text-hand'
      >
        {lang === 'ar' ? '→' : '←'} {w.back}
      </a>
      <span className='flex-1' />
      <label className='flex items-center gap-2 text-meta text-ink-soft'>
        {w.look}
        <select
          value={look}
          onChange={e => onLook(lookOf(e.currentTarget.value).id)}
          className='h-7 rounded-soft border border-rule-strong bg-ground-raised px-2 text-ui text-ink'
        >
          {LOOKS.map(l => (
            <option key={l.id} value={l.id}>
              {l.name[lang]}
            </option>
          ))}
        </select>
      </label>
      <a
        href={q(lang === 'ar' ? 'en' : 'ar')}
        lang={lang === 'ar' ? 'en' : 'ar'}
        className='text-ui text-ink no-underline hover:text-hand'
      >
        {w.other}
      </a>
    </header>
  );
}

export function EditorPage(): React.JSX.Element {
  const asked = React.useMemo(fromAddress, []);
  const { lang, card } = asked;
  const [look, setLook] = React.useState<LookId>(asked.look);
  const theme = lookOf(look).theme;
  useLookOnRoot(theme);
  const w = WORDS[lang];
  const rtl = lang === 'ar';
  const doc = React.useMemo(() => wallDoc(lang), [lang]);

  // The look is kept in the address, so the poster's link back keeps it.
  React.useEffect(() => {
    const p = new URLSearchParams(location.search);
    if (look === LOOKS[0].id) p.delete('look');
    else p.set('look', look);
    const s = p.toString();
    history.replaceState(null, '', `${location.pathname}${s ? `?${s}` : ''}`);
  }, [look]);

  const exporters = React.useCallback(
    (defaults: readonly Exporter[]): readonly Exporter[] => [
      ...defaults,
      pngExporter({ label: w.png }),
      pdfExporter({ label: w.pdf, paperWords: w.paper }),
    ],
    [w]
  );
  return (
    <main className='flex h-dvh flex-col'>
      <h1 className='sr-only'>{w.title}</h1>
      <Editor
        defaultDoc={doc}
        theme={theme}
        fontSet={WALL_FONTS}
        dir={rtl ? 'rtl' : 'ltr'}
        header={<HostBar lang={lang} look={look} onLook={setLook} />}
        fileName={w.file}
        exportFileName='front-end-patterns'
        exporters={exporters}
        {...(rtl
          ? {
              labels: EDITOR_AR,
              editorLabels: EDITOR_LABELS_AR,
              templates: DEFAULT_TEMPLATES_AR,
            }
          : {})}
      >
        <Opening card={card} />
      </Editor>
    </main>
  );
}
