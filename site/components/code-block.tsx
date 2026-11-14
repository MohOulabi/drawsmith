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

/**
 * A code block: Shiki's `<pre>`, under a head with the file name or the
 * language, and a copy button. The text copied is the code as shown,
 * without the notes that highlight lines.
 */
export function CodeBlock({
  title,
  language,
  children,
  ...props
}: ComponentProps<'pre'> & { title?: string; language?: string }) {
  const ref = useRef<HTMLPreElement>(null);
  const inTabs = useContext(InTabs);
  const label =
    title ?? (language ? (LANGUAGE_NAMES[language] ?? language) : 'code');
  return (
    <figure className='code-block' data-language={language}>
      <figcaption className='code-head'>
        <span>{inTabs && !title ? '' : label}</span>
        <CopyButton target={() => ref.current?.textContent ?? ''} />
      </figcaption>
      <pre ref={ref} {...props}>
        {children}
      </pre>
    </figure>
  );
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
  return (
    <InTabs.Provider value={true}>
      <TabsPrimitive.Root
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

/** One tab. */
export function CodeBlockTabsTrigger({
  value,
  children,
}: {
  value: string;
  children: ReactNode;
}) {
  return (
    <TabsPrimitive.Trigger className='code-tab' value={value}>
      {children}
    </TabsPrimitive.Trigger>
  );
}

/** What one tab shows. */
export function CodeBlockTab({
  value,
  children,
}: {
  value: string;
  children: ReactNode;
}) {
  return (
    <TabsPrimitive.Content value={value} tabIndex={-1}>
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
