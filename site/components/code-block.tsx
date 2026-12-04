'use client';

import { Tabs as TabsPrimitive } from 'radix-ui';
import {
  type ComponentProps,
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { CheckIcon } from '@/components/icons/check';
import { CopyIcon } from '@/components/icons/copy';
import type { FileTagName as FileTag } from '~/lib/example-files';
import {
  CodeNotes,
  type NoteItem,
  pointAt,
  SHOW_LINES,
  type ShowLines,
} from './code-notes';

/** The names of languages, for the label of a block that has no file
 *  name. */
const LANGUAGE_NAMES: Record<string, string> = {
  ts: 'TypeScript',
  tsx: 'TSX',
  js: 'JavaScript',
  jsx: 'JSX',
  json: 'JSON',
  drawsmith: 'Drawsmith document',
  css: 'CSS',
  sh: 'terminal',
  bash: 'terminal',
  shell: 'terminal',
  md: 'Markdown',
  mdx: 'MDX',
  mermaid: 'Mermaid',
  html: 'HTML',
};

/** Whether a block sits inside tabs that already name it. */
const InTabs = createContext(false);

/** Copies a block's text, saying so for a moment after. */
function CopyButton({ target }: { target: () => string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type='button'
      className='copy'
      onClick={() => {
        void navigator.clipboard?.writeText(target()).then(() => {
          setDone(true);
          setTimeout(() => setDone(false), 1500);
        });
      }}
    >
      {done ? <CheckIcon /> : <CopyIcon />}
      <span>{done ? 'Copied' : 'Copy'}</span>
    </button>
  );
}

/** The words of each tag, in a file's head and on its tab. */
export const TAG_WORDS: Record<FileTag | 'stand-in', string> = {
  new: 'new',
  changed: 'changed',
  add: 'add these lines',
  'stand-in': 'stand-in',
};

/** A name of the API linked from the code, for the list under it. */
export interface CodeNameLink {
  name: string;
  href: string;
}

/**
 * A code block: Shiki's `<pre>`, under a head with the file name or the
 * language, and a copy button. Copy copies `copy` when given (a shown
 * file, as the reader writes it), else the code as shown. Under the code,
 * a file's notes are listed, and the names it links are listed for the
 * keyboard: inside the code each link is out of the tab order.
 */
export function CodeBlock({
  title,
  language,
  copy,
  notes,
  names,
  tag,
  standIn,
  children,
  ...props
}: ComponentProps<'pre'> & {
  title?: string;
  language?: string;
  copy?: string;
  notes?: readonly NoteItem[];
  names?: readonly CodeNameLink[];
  tag?: FileTag | undefined;
  standIn?: string | undefined;
}) {
  const ref = useRef<HTMLPreElement>(null);
  const inTabs = useContext(InTabs);
  usePrintOpensFolds(ref);
  const label =
    title ?? (language ? (LANGUAGE_NAMES[language] ?? language) : 'code');
  const shownTag = standIn ? 'stand-in' : tag;
  return (
    <figure className='code-block' data-language={language} data-file={title}>
      <figcaption className='code-head'>
        <span>{inTabs && !title ? '' : label}</span>
        {shownTag ? (
          <span className='code-tag' data-tag={shownTag}>
            {TAG_WORDS[shownTag]}
          </span>
        ) : null}
        <CopyButton target={() => copy ?? ref.current?.textContent ?? ''} />
      </figcaption>
      {standIn ? (
        <p className='code-standin'>
          A stand-in so the example runs. Replace it with {standIn}.
        </p>
      ) : null}
      <pre ref={ref} {...props}>
        {children}
      </pre>
      {notes?.length || names?.length ? (
        <div className='code-foot'>
          {notes?.length ? <CodeNotes notes={notes} /> : null}
          {names?.length ? (
            <details className='code-names'>
              <summary>
                {names.length === 1
                  ? 'One name in this code'
                  : `${names.length} names in this code`}
              </summary>
              <ul>
                {names.map(n => (
                  <li key={`${n.name} ${n.href}`}>
                    <a href={n.href}>
                      <code>{n.name}</code>
                    </a>
                  </li>
                ))}
              </ul>
            </details>
          ) : null}
        </div>
      ) : null}
    </figure>
  );
}

/** Opens a block's folded imports while the page is printed, and closes
 *  again those that were closed. */
function usePrintOpensFolds(ref: { current: HTMLPreElement | null }) {
  useEffect(() => {
    let opened: HTMLDetailsElement[] = [];
    const before = () => {
      opened = [
        ...(ref.current?.querySelectorAll<HTMLDetailsElement>(
          'details.code-fold:not([open])'
        ) ?? []),
      ];
      for (const fold of opened) fold.open = true;
    };
    const after = () => {
      for (const fold of opened) fold.open = false;
      opened = [];
    };
    window.addEventListener('beforeprint', before);
    window.addEventListener('afterprint', after);
    return () => {
      window.removeEventListener('beforeprint', before);
      window.removeEventListener('afterprint', after);
    };
  }, [ref]);
}

/** Tabs over code blocks (the package managers of an install line, or
 *  files that belong together), in the brand's tab row. */
export function CodeBlockTabs({
  defaultValue,
  groupId,
  children,
}: {
  defaultValue?: string;
  groupId?: string;
  persist?: boolean;
  children: ReactNode;
}) {
  const [value, setValue] = usePersisted(groupId, defaultValue);
  const root = useRef<HTMLDivElement>(null);
  const choose = useRef(setValue);
  choose.current = setValue;
  useEffect(() => {
    // A page's pointer at lines of this code (`Lines`) opens their file's
    // tab, then shows the lines inside the code box.
    const el = root.current;
    if (!el) return;
    const show = (event: Event) => {
      const { file, lines } = (event as CustomEvent<ShowLines>).detail;
      choose.current(file);
      // The tab is drawn by the next frame; its lines are shown in the one
      // after, once its box has a size.
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          const panel = [...el.querySelectorAll('[data-tab]')].find(
            p => p.getAttribute('data-tab') === file
          );
          pointAt(panel?.querySelector('figure') ?? null, lines);
        })
      );
    };
    el.addEventListener(SHOW_LINES, show);
    return () => el.removeEventListener(SHOW_LINES, show);
  }, []);
  return (
    <InTabs.Provider value={true}>
      <TabsPrimitive.Root
        ref={root}
        className='code-tabs'
        value={value}
        onValueChange={setValue}
      >
        {children}
      </TabsPrimitive.Root>
    </InTabs.Provider>
  );
}

/** The row of tabs. */
export function CodeBlockTabsList({
  label = 'Versions of this code',
  children,
}: {
  label?: string;
  children: ReactNode;
}) {
  return (
    <TabsPrimitive.List className='code-tabs-list' aria-label={label}>
      {children}
    </TabsPrimitive.List>
  );
}

/** One tab, with the file's tag after its name when it has one. */
export function CodeBlockTabsTrigger({
  value,
  tag,
  children,
}: {
  value: string;
  tag?: FileTag | 'stand-in' | undefined;
  children: ReactNode;
}) {
  return (
    <TabsPrimitive.Trigger className='code-tab' value={value}>
      {children}
      {tag ? (
        <span className='code-tag' data-tag={tag}>
          {TAG_WORDS[tag]}
        </span>
      ) : null}
    </TabsPrimitive.Trigger>
  );
}

/** What one tab shows. Every tab's code is in the page, the others
 *  hidden, so a page read with no script or printed shows each file. */
export function CodeBlockTab({
  value,
  children,
}: {
  value: string;
  children: ReactNode;
}) {
  return (
    <TabsPrimitive.Content
      value={value}
      tabIndex={-1}
      forceMount
      data-tab={value}
    >
      {children}
    </TabsPrimitive.Content>
  );
}

const LISTENERS = new Map<string, Set<(value: string) => void>>();

/** A tab choice shared by every group with the same id on the page, and
 *  kept for the reader's next visit (npm, pnpm or bun, chosen once). The
 *  first render is the default, as on the server; a kept choice follows. */
function usePersisted(
  id: string | undefined,
  initial: string | undefined
): [string | undefined, (value: string) => void] {
  const [value, setValue] = useState(initial);
  useEffect(() => {
    if (!id) return;
    try {
      const kept = window.localStorage.getItem(`drawsmith-tab-${id}`);
      if (kept) setValue(kept);
    } catch {}
    let set = LISTENERS.get(id);
    if (!set) {
      set = new Set();
      LISTENERS.set(id, set);
    }
    set.add(setValue);
    return () => {
      set.delete(setValue);
    };
  }, [id]);
  return [
    value,
    next => {
      setValue(next);
      if (!id) return;
      for (const listener of LISTENERS.get(id) ?? []) listener(next);
      try {
        window.localStorage.setItem(`drawsmith-tab-${id}`, next);
      } catch {}
    },
  ];
}
