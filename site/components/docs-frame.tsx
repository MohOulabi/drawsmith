'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useTheme } from 'next-themes';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { CloseIcon } from '@/components/icons/close';
import { MoonIcon } from '@/components/icons/moon';
import { PanelIcon } from '@/components/icons/panel';
import { SearchIcon } from '@/components/icons/search';
import { SunIcon } from '@/components/icons/sun';
import { Kbd } from '@/components/ui/kbd';
import type { NavArea, NavLink, NavSection } from '~/lib/nav';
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
      {/* Both icons are in the page and the mode's class on <html>, set
          before the first paint, shows one, so the server's guess never
          flips once the page runs. */}
      <span className='mode-icon to-light' aria-hidden='true'>
        <SunIcon />
      </span>
      <span className='mode-icon to-dark' aria-hidden='true'>
        <MoonIcon />
      </span>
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
        onPointerEnter={search.warm}
        onFocus={search.warm}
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
        onPointerEnter={search.warm}
        onFocus={search.warm}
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
      <span>{words.betaRest}</span>
    </aside>
  );
}

/** Where the sidebar keeps which groups a reader opened or shut. */
const GROUPS_KEY = 'drawsmith-docs-groups';

/** The groups a reader opened or shut, by area and title. */
function readGroups(): Record<string, boolean> {
  try {
    const value = JSON.parse(localStorage.getItem(GROUPS_KEY) ?? '{}');
    return value && typeof value === 'object' ? value : {};
  } catch {
    return {};
  }
}

function keepGroup(key: string, open: boolean): void {
  try {
    localStorage.setItem(
      GROUPS_KEY,
      JSON.stringify({ ...readGroups(), [key]: open })
    );
  } catch {
    // Storage may be shut: the group still opens and shuts.
  }
}

/** A planned page: a link to the roadmap where that is shown, else its
 *  name alone, each with the tag. */
function Soon({ item }: { item: NavLink }) {
  const words = (
    <>
      <span>{item.name}</span>
      <span className='soon-tag'>soon</span>
    </>
  );
  return item.url ? (
    <Link href={item.url} className='soon'>
      {words}
    </Link>
  ) : (
    <span className='soon'>{words}</span>
  );
}

/** The links of one group, the page in view marked. */
function SideLinks({ section, here }: { section: NavSection; here: string }) {
  return (
    <ul>
      {section.items.map(item => (
        <li key={`${item.name} ${item.url}`}>
          {item.soon ? (
            <Soon item={item} />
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
  );
}

/**
 * One group of the sidebar. A group with a head opens and shuts, and
 * remembers which for the next page; the group of the page in view is
 * always open. A group with no head is always open.
 */
function SideSection({
  area,
  section,
  here,
  stored,
}: {
  area: string;
  section: NavSection;
  here: string;
  stored: Record<string, boolean>;
}) {
  const holds = section.items.some(i => i.url === here);
  const key = `${area}:${section.title ?? ''}`;
  if (!section.title) return <SideLinks section={section} here={here} />;
  if (section.soon)
    return (
      <div className='nav-group nav-group-soon'>
        <Soon item={section.soon} />
      </div>
    );
  return (
    <details
      className='nav-group'
      open={holds || stored[key] === true}
      onToggle={event => {
        const open = (event.currentTarget as HTMLDetailsElement).open;
        if (open !== (holds || stored[key] === true)) keepGroup(key, open);
      }}
    >
      <summary>{section.title}</summary>
      <SideLinks section={section} here={here} />
    </details>
  );
}

/** The area a page is in: the one whose list holds it, else Learn. */
function areaOf(areas: NavArea[], here: string): NavArea | undefined {
  return (
    areas.find(a =>
      a.sections.some(s => s.items.some(i => i.url === here && !i.soon))
    ) ?? areas.find(a => a.id === 'learn')
  );
}

/** The bar, the sidebar and the page between them. The sidebar shows the
 *  four areas as tabs that stand still and, under them in a list of its
 *  own that scrolls, the one fixed list of the area the reader is in. */
export function DocsFrame({
  areas,
  children,
}: {
  areas: NavArea[];
  children: ReactNode;
}) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const [stored, setStored] = useState<Record<string, boolean>>({});
  const list = useRef<HTMLDivElement>(null);
  const here = path?.replace(/\/$/, '') || '/';
  // A page chosen in the sidebar closes it, and the groups the reader
  // opened before are read again.
  useEffect(() => {
    if (path) setOpen(false);
    setStored(readGroups());
  }, [path]);
  // The page in view stays in view in the list, which scrolls on its own.
  // biome-ignore lint/correctness/useExhaustiveDependencies: run again when the page or the open groups change, which move the link
  useEffect(() => {
    const box = list.current;
    const link = box?.querySelector<HTMLElement>('a[aria-current="page"]');
    if (!box || !link) return;
    const top = link.offsetTop - box.offsetTop;
    if (
      top < box.scrollTop ||
      top + link.offsetHeight > box.scrollTop + box.clientHeight
    )
      box.scrollTop = top - box.clientHeight / 3;
  }, [here, stored]);
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);
  const area = areaOf(areas, here);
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
          </ul>
          <div className='side-list' ref={list}>
            {area?.sections.map(section => (
              <SideSection
                key={section.title ?? area.id}
                area={area.id}
                section={section}
                here={here}
                stored={stored}
              />
            ))}
          </div>
        </nav>
        <main id='main' className='docs-main'>
          {children}
        </main>
      </div>
    </>
  );
}
