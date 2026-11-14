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
import type { NavArea, NavSection } from '~/lib/nav';
import { SITE } from '~/lib/site';
import { FRAME_WORDS, type FrameWords } from './frame-words';
import { GitHubMark, Mark } from './logo';
import { useSearch } from './providers';

/** A link to the same page in the other language. */
export interface LanguageLink {
  href: string;
  /** The other language's name, in that language. */
  label: string;
  lang: string;
}

/** Light or dark, by a press: the reader's system setting until then. */
export function ModeToggle({ words = FRAME_WORDS }: { words?: FrameWords }) {
  const { resolvedTheme, setTheme } = useTheme();
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  const dark = ready && resolvedTheme === 'dark';
  return (
    <button
      type='button'
      className='icon-button'
      onClick={() => setTheme(dark ? 'light' : 'dark')}
      aria-label={dark ? words.toLight : words.toDark}
      title={dark ? words.toLight : words.toDark}
    >
      {dark ? <SunIcon /> : <MoonIcon />}
    </button>
  );
}

/** The bar every page has: the mark, the search, three links (the docs,
 *  the editor and the source on GitHub) and the mode. `menu` adds the
 *  button that opens the sidebar on a narrow window, and `language` a link
 *  to the page in its other language. */
export function Masthead({
  section,
  menu,
  language,
  words = FRAME_WORDS,
  home = '/',
}: {
  section?: string;
  menu?: { open: boolean; toggle: () => void };
  language?: LanguageLink;
  words?: FrameWords;
  /** Where the mark leads. */
  home?: string;
}) {
  const search = useSearch();
  return (
    <header className='masthead'>
      <a className='skip-link' href='#main'>
        {words.skip}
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
      <Link className='lockup' href={home}>
        <Mark />
        <span>Drawsmith</span>
      </Link>
      {section ? (
        <Link className='section-name' href='/docs'>
          {section}
        </Link>
      ) : null}
      <span className='version' dir='ltr'>
        0.x · beta
      </span>
      <span className='gap' />
      <button
        type='button'
        className='search-field'
        onClick={() => search.setOpen(true)}
        aria-haspopup='dialog'
      >
        <SearchIcon />
        <span>{words.search}</span>
        <Kbd>⌘K</Kbd>
      </button>
      <button
        type='button'
        className='icon-button search-button'
        onClick={() => search.setOpen(true)}
        aria-haspopup='dialog'
        aria-label={words.search}
      >
        <SearchIcon />
      </button>
      <nav aria-label='Site'>
        <Link href='/docs' className='wide-only'>
          {words.docs}
        </Link>
        <Link href='/examples' className='wide-only'>
          {words.examples}
        </Link>
        <Link href='/editor' className='wide-only'>
          {words.editor}
        </Link>
        <a href={SITE.repository}>
          <GitHubMark />
          <span className='wide-only' aria-hidden='true'>
            {words.source}
          </span>
          <span className='sr-only'>{words.sourceName}</span>
        </a>
        {language ? (
          <Link
            className='language'
            href={language.href}
            prefetch={false}
            lang={language.lang}
            hrefLang={language.lang}
          >
            {language.label}
          </Link>
        ) : null}
      </nav>
      <ModeToggle words={words} />
    </header>
  );
}

/** The beta note under the bar. */
export function BetaNote({ words = FRAME_WORDS }: { words?: FrameWords }) {
  return (
    <aside className='beta-note' aria-label={words.betaLabel}>
      <b>{words.betaLead}</b>
      <span>
        {words.betaRest}{' '}
        <Link href='/docs/start/compatibility'>{words.stable}</Link>
      </span>
    </aside>
  );
}

/** The links of one section of the sidebar, the page in view marked. */
function SideSection({ section, here }: { section: NavSection; here: string }) {
  return (
    <div>
      {section.title ? <h2>{section.title}</h2> : null}
      <ul>
        {section.items.map(item => (
          <li
            key={`${item.name} ${item.url}`}
            data-depth={item.depth || undefined}
          >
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
  );
}

/** The area a page is in, by its address: a package's pages are in
 *  Packages, the use cases in Use cases, everything else in Start. */
function areaOf(areas: NavArea[], here: string): NavArea | undefined {
  const id = here.startsWith('/docs/packages')
    ? 'packages'
    : here.startsWith('/docs/use-cases')
      ? 'use-cases'
      : 'start';
  return areas.find(a => a.id === id);
}

/** The bar, the sidebar and the page between them. The sidebar shows the
 *  three areas as a row of links and then only the area the reader is in.
 *  In Packages it lists the packages, and inside one it shows that
 *  package's own pages. */
export function DocsFrame({
  areas,
  children,
}: {
  areas: NavArea[];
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
  const area = areaOf(areas, here);
  const pkg = area?.packages.find(p =>
    p.sections.some(s => s.items.some(i => i.url === here))
  );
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
          <ul className='area-switch' aria-label='Areas'>
            {areas.map(a => (
              <li key={a.id}>
                <Link
                  href={a.url}
                  aria-current={a.id === area?.id ? 'true' : undefined}
                >
                  {a.title}
                </Link>
              </li>
            ))}
            <li>
              <Link
                href='/docs/roadmap'
                aria-current={here === '/docs/roadmap' ? 'page' : undefined}
              >
                Roadmap
              </Link>
            </li>
          </ul>
          {pkg ? (
            <>
              <Link className='nav-back' href={area?.url ?? '/docs/packages'}>
                All packages
              </Link>
              <p className='nav-package'>{pkg.title}</p>
              {pkg.sections.map(section => (
                <SideSection
                  key={section.title ?? 'overview'}
                  section={section}
                  here={here}
                />
              ))}
            </>
          ) : (
            area?.sections.map(section => (
              <SideSection
                key={section.title ?? area.id}
                section={section}
                here={here}
              />
            ))
          )}
        </nav>
        <main id='main' className='docs-main'>
          {children}
        </main>
      </div>
    </>
  );
}
