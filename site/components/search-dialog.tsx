'use client';

import {
  flexsearchStaticClient,
  useFlexsearchStatic,
} from 'fumadocs-core/search/client/flexsearch-static';
import { useRouter } from 'next/navigation';
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command';
import { Kbd } from '@/components/ui/kbd';

/** Where the index is: one file written when the site is built. */
const INDEX = '/api/search.json';

/** Fetches the index and builds it in the page, ahead of the first
 *  search. The search keeps what is built, so the first words typed find
 *  it ready. */
export async function warmSearchIndex(): Promise<void> {
  await flexsearchStaticClient({ from: INDEX }).search('');
}

/** A result as the index gives it. */
interface Hit {
  id: string;
  url: string;
  type: 'page' | 'heading' | 'text';
  content: string;
  breadcrumbs?: string[];
}

/** The results of one page: its title once, then what matched in it. */
interface PageHits {
  url: string;
  title: string;
  /** Where the page sits, as the sidebar names it. */
  crumbs: string[];
  /** Headings and passages of the page that matched, in the index's
   *  order. */
  parts: Hit[];
}

/** The most passages shown under one page, and pages in all. */
const PARTS_A_PAGE = 5;
const PAGES = 12;

/** Results grouped by page, in the order the index ranked them. */
function byPage(hits: Hit[]): PageHits[] {
  const pages = new Map<string, PageHits>();
  for (const hit of hits) {
    const url = hit.url.split('#')[0] ?? hit.url;
    let page = pages.get(url);
    if (!page) {
      page = { url, title: '', crumbs: [], parts: [] };
      pages.set(url, page);
    }
    if (hit.type === 'page') {
      page.title = words(hit.content);
      page.crumbs = hit.breadcrumbs ?? [];
    } else if (page.parts.length < PARTS_A_PAGE) page.parts.push(hit);
  }
  return [...pages.values()].slice(0, PAGES);
}

/** A table row is indexed as a small Markdown table: the header row, the
 *  rule and the row. Its own cells are shown, without the header's. */
function cells(text: string): string {
  if (!text.includes('|')) return text;
  const rows = text
    .split('\n')
    .filter(line => line.includes('|') && !/^[\s|:-]+$/.test(line));
  const row = rows[rows.length - 1] ?? text;
  return row
    .split('|')
    .map(cell => cell.trim())
    .filter(cell => cell)
    .join(' · ');
}

/** Markdown marks out of running words. */
function words(text: string): string {
  return text
    .replace(/<\/?[^>]+>/g, '')
    .replace(/[`*_]/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1');
}

/** The words typed, as one pattern, or null when there is nothing to
 *  mark. */
function patternOf(query: string): RegExp | null {
  const terms = query
    .trim()
    .split(/\s+/)
    .filter(term => term.length > 1)
    .map(term => term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  return terms.length > 0 ? new RegExp(`(${terms.join('|')})`, 'gi') : null;
}

/** Words with what was typed marked in them. */
function marked(text: string, pattern: RegExp | null, key: string) {
  if (!pattern) return text;
  // Split by a pattern with one group: the odd pieces are the matches.
  return text.split(pattern).map((piece, i) =>
    i % 2 === 1 ? (
      // The pieces of one split never change order.
      // biome-ignore lint/suspicious/noArrayIndexKey: a fixed split
      <mark key={`${key}-${i}`}>{piece}</mark>
    ) : (
      piece
    )
  );
}

/** A result's words as the page shows them: code as code, and what was
 *  typed marked. */
function Passage({ text, pattern }: { text: string; pattern: RegExp | null }) {
  // Split by backticks: the odd pieces are code.
  const pieces = cells(text).split('`');
  return (
    <>
      {pieces.map((piece, i) =>
        i % 2 === 1 ? (
          // The pieces of one passage never change order.
          // biome-ignore lint/suspicious/noArrayIndexKey: a fixed split
          <code key={i}>{marked(piece, pattern, `c${i}`)}</code>
        ) : (
          marked(words(piece), pattern, `t${i}`)
        )
      )}
    </>
  );
}

/**
 * The search, in the brand's command palette: the index is one file built
 * with the site (`/api/search.json`), searched in the page, so it works on a
 * static host with no server. Results are grouped by page: where the page
 * sits and its title once, then the headings and passages of it that
 * matched, with code shown as code and what was typed marked.
 */
export function SearchDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const { search, onSearchChange, data, isLoading, error } =
    useFlexsearchStatic({
      from: INDEX,
      delayMs: 80,
    });
  const hits: Hit[] = [];
  for (const item of data?.items ?? []) {
    const rows = 'rows' in item ? item.rows : [item];
    for (const row of rows)
      if (typeof row.content === 'string')
        hits.push({
          id: row.id,
          url: row.url,
          type: row.type,
          content: row.content,
          ...(Array.isArray(row.breadcrumbs)
            ? {
                breadcrumbs: row.breadcrumbs.filter(
                  (crumb): crumb is string => typeof crumb === 'string'
                ),
              }
            : {}),
        });
  }
  const pages = byPage(hits);
  const pattern = patternOf(search);
  const go = (url: string) => {
    onOpenChange(false);
    router.push(url);
  };
  return (
    <CommandDialog
      open={open}
      onOpenChange={onOpenChange}
      title='Search the docs'
      description='Type to find a page, a heading or a line in the docs.'
      commandProps={{ shouldFilter: false, loop: true }}
      // Reading passages wants more room than choosing a command.
      className='max-w-[680px]'
    >
      <CommandInput
        value={search}
        onValueChange={onSearchChange}
        placeholder='Search the docs'
        end={<Kbd>Esc</Kbd>}
      />
      <CommandList className='max-h-[min(64vh,640px)]'>
        {search.length > 0 && !isLoading && error ? (
          <CommandEmpty>
            The search could not load. Reload the page to try again.
          </CommandEmpty>
        ) : search.length > 0 && !isLoading && hits.length === 0 ? (
          <CommandEmpty>Nothing in the docs matches that.</CommandEmpty>
        ) : null}
        {pages.map(page => (
          <CommandGroup
            key={page.url}
            heading={
              page.crumbs.length > 0 ? page.crumbs.join(' / ') : undefined
            }
          >
            <CommandItem
              value={page.url}
              onSelect={() => go(page.url)}
              className='search-page h-auto min-h-[34px] py-1.5'
            >
              <b>{marked(page.title || page.url, pattern, 'title')}</b>
            </CommandItem>
            {page.parts.map(part => (
              <CommandItem
                key={part.id}
                value={part.id}
                onSelect={() => go(part.url)}
                className='search-part h-auto min-h-[34px] py-1.5'
                data-kind={part.type}
              >
                <span>
                  <Passage text={part.content} pattern={pattern} />
                </span>
              </CommandItem>
            ))}
          </CommandGroup>
        ))}
      </CommandList>
    </CommandDialog>
  );
}
