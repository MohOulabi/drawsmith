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

/* The search's code is not part of any page: it loads once the page is
   idle, so it is there before the reader reaches for it. Its index, a
   larger file, loads when the reader points at or focuses the search, or
   opens it. */
const loadDialog = () => import('./search-dialog');
const SearchDialog = dynamic(() => loadDialog().then(m => m.SearchDialog), {
  ssr: false,
});

/** Loads the index ahead of the first search, once. A failure is left for
 *  the dialog to say when the reader searches. */
function warmIndex(): void {
  loadDialog()
    .then(m => m.warmSearchIndex())
    .catch(() => {});
}

interface SearchState {
  open: boolean;
  setOpen: (open: boolean) => void;
  /** Loads the index now: the reader is about to search. */
  warm: () => void;
}

const SearchContext = createContext<SearchState>({
  open: false,
  setOpen: () => {},
  warm: () => {},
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
    if (next) {
      setWanted(true);
      warmIndex();
    }
    setOpen(next);
  }, []);
  const warm = useCallback(() => {
    setWanted(true);
    warmIndex();
  }, []);
  // Once the page is idle, the dialog's code is loaded and the dialog is
  // mounted closed, so opening it is only a change of state.
  useEffect(() => {
    const ready = () => {
      loadDialog()
        .then(() => setWanted(true))
        .catch(() => {});
    };
    if (typeof window.requestIdleCallback === 'function') {
      const id = window.requestIdleCallback(ready, { timeout: 3000 });
      return () => window.cancelIdleCallback(id);
    }
    const id = window.setTimeout(ready, 1000);
    return () => window.clearTimeout(id);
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
        toggle(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [toggle]);
  const search = useMemo(
    () => ({ open, setOpen: toggle, warm }),
    [open, toggle, warm]
  );
  return (
    <ThemeProvider attribute='class' defaultTheme='system' enableSystem>
      <SearchContext.Provider value={search}>
        {children}
        {wanted ? <SearchDialog open={open} onOpenChange={toggle} /> : null}
      </SearchContext.Provider>
    </ThemeProvider>
  );
}
