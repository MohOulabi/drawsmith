'use client';

import dynamic from 'next/dynamic';
import { ThemeProvider } from 'next-themes';
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';

/* The search and its index load the first time the search is opened, not
   with every page. */
const SearchDialog = dynamic(
  () => import('./search-dialog').then(m => m.SearchDialog),
  { ssr: false }
);

interface SearchState {
  open: boolean;
  setOpen: (open: boolean) => void;
}

const SearchContext = createContext<SearchState>({
  open: false,
  setOpen: () => {},
});

/** Whether the search is open, and the way to open it. */
export function useSearch(): SearchState {
  return useContext(SearchContext);
}

/**
 * What every page shares: the light or dark mode (the reader's system
 * setting until they choose, kept as a class on <html> that the engine's
 * and the brand's stylesheets both read), and the search, opened from the
 * bar or by Cmd+K or Ctrl+K, or `/`.
 */
export function Providers({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [wanted, setWanted] = useState(false);
  const toggle = useCallback((next: boolean) => {
    if (next) setWanted(true);
    setOpen(next);
  }, []);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const typing =
        event.target instanceof HTMLElement &&
        (event.target.isContentEditable ||
          /^(INPUT|TEXTAREA|SELECT)$/.test(event.target.tagName));
      // Inside an editor, and on the editor's own page, these keys are the
      // editor's: its command palette, and a character typed into a node.
      const inEditor =
        (event.target instanceof Element &&
          event.target.closest(
            '[data-slot="editor-frame"], [role="application"]'
          ) !== null) ||
        /\/editor\/?$/.test(window.location.pathname);
      if (event.defaultPrevented || inEditor) return;
      if (
        (event.key === 'k' && (event.metaKey || event.ctrlKey)) ||
        (event.key === '/' && !typing)
      ) {
        event.preventDefault();
        setWanted(true);
        setOpen(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const search = useMemo(() => ({ open, setOpen: toggle }), [open, toggle]);
  return (
    <ThemeProvider attribute='class' defaultTheme='system' enableSystem>
      <SearchContext.Provider value={search}>
        {children}
        {wanted ? <SearchDialog open={open} onOpenChange={toggle} /> : null}
      </SearchContext.Provider>
    </ThemeProvider>
  );
}
