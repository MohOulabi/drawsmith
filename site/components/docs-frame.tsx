'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useTheme } from 'next-themes';
import { type ReactNode, useEffect, useState } from 'react';
import { CloseIcon } from '@/components/icons/close';
import { MoonIcon } from '@/components/icons/moon';
import { PanelIcon } from '@/components/icons/panel';
import { SearchIcon } from '@/components/icons/search';
import { SunIcon } from '@/components/icons/sun';
import { Kbd } from '@/components/ui/kbd';
import { SITE } from '~/lib/site';
import { GitHubMark, Mark } from './logo';
import { useSearch } from './providers';

/** One section of the sidebar: a plain head and its pages. An item with
 *  `soon` is a page that is planned and not yet written. */
export interface NavSection {
  title: string;
  items: { name: string; url: string; soon?: boolean }[];
}

/** Light or dark, by a press: the reader's system setting until then. */
export function ModeToggle() {
  const { resolvedTheme, setTheme } = useTheme();
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  const dark = ready && resolvedTheme === 'dark';
  return (
    <button
      type='button'
      className='icon-button'
      onClick={() => setTheme(dark ? 'light' : 'dark')}
      aria-label={dark ? 'Use light mode' : 'Use dark mode'}
      title={dark ? 'Use light mode' : 'Use dark mode'}
    >
      {dark ? <SunIcon /> : <MoonIcon />}
    </button>
  );
}

/** The bar every page has: the mark, the search, three links (the docs,
 *  the editor and the source on GitHub) and the mode. `menu` adds the button that opens the sidebar on a narrow
 *  window. */
export function Masthead({
  section,
  menu,
}: {
  section?: string;
  menu?: { open: boolean; toggle: () => void };
}) {
  const search = useSearch();
  return (
    <header className='masthead'>
      <a className='skip-link' href='#main'>
        Skip to the page
      </a>
      {menu ? (
        <button
          type='button'
          className='icon-button menu-button'
          aria-expanded={menu.open}
          aria-controls='docs-nav'
          aria-label={menu.open ? 'Close the pages' : 'Open the pages'}
          onClick={menu.toggle}
        >
          {menu.open ? <CloseIcon /> : <PanelIcon />}
        </button>
      ) : null}
      <Link className='lockup' href='/'>
        <Mark />
        <span>Drawsmith</span>
      </Link>
      {section ? (
        <Link className='section-name' href='/docs'>
          {section}
        </Link>
      ) : null}
      <span className='version'>0.x · beta</span>
      <span className='gap' />
      <button
        type='button'
        className='search-field'
        onClick={() => search.setOpen(true)}
        aria-haspopup='dialog'
      >
        <SearchIcon />
        <span>Search the docs</span>
        <Kbd>⌘K</Kbd>
      </button>
      <button
        type='button'
        className='icon-button search-button'
        onClick={() => search.setOpen(true)}
        aria-haspopup='dialog'
        aria-label='Search the docs'
      >
        <SearchIcon />
      </button>
      <nav aria-label='Site'>
        <Link href='/docs' className='wide-only'>
          Docs
        </Link>
        <Link
          href='/docs/start/editing#the-ready-made-editor'
          className='wide-only'
        >
          Editor
        </Link>
        <a href={SITE.repository}>
          <GitHubMark />
          <span className='wide-only'>GitHub</span>
          <span className='sr-only'>Drawsmith on GitHub</span>
        </a>
      </nav>
      <ModeToggle />
    </header>
  );
}

/** The beta note under the bar. */
export function BetaNote() {
  return (
    <aside className='beta-note' aria-label='Before version 1'>
      <b>Beta before version 1.</b>
      <span>
        The document format and the API may still change.{' '}
        <Link href='/docs/reference/compatibility'>What stays stable</Link>
      </span>
    </aside>
  );
}

/** The bar, the sidebar and the page between them. */
export function DocsFrame({
  sections,
  children,
}: {
  sections: NavSection[];
  children: ReactNode;
}) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  // A page chosen in the sidebar closes it.
  useEffect(() => {
    if (path) setOpen(false);
  }, [path]);
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);
  const here = path?.replace(/\/$/, '') || '/';
  return (
    <>
      <Masthead
        section='Docs'
        menu={{ open, toggle: () => setOpen(o => !o) }}
      />
      <BetaNote />
      <div className='docs'>
        <nav
          id='docs-nav'
          className='side-nav'
          aria-label='Docs'
          data-open={open}
        >
          {sections.map(section => (
            <div key={section.title}>
              <h2>{section.title}</h2>
              <ul>
                {section.items.map(item => (
                  <li key={item.name}>
                    {item.soon ? (
                      <Link href={item.url} className='soon'>
                        <span>{item.name}</span>
                        <span className='soon-tag'>soon</span>
                      </Link>
                    ) : (
                      <Link
                        href={item.url}
                        aria-current={item.url === here ? 'page' : undefined}
                      >
                        {item.name}
                      </Link>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>
        <main id='main' className='docs-main'>
          {children}
        </main>
      </div>
    </>
  );
}
