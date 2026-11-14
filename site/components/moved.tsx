import type { Metadata } from 'next';
import Link from 'next/link';
import { ROADMAP } from '~/lib/roadmap';
import type { MovedPage } from '~/lib/share';

/** What a page that moved says to a search engine: where it is now, and
 *  not to list the old address. */
export function movedMetadata(page: MovedPage): Metadata {
  const image = `/og/${page.share}`;
  return {
    title: page.title,
    description: `This page is now part of the ${page.title} page.`,
    alternates: { canonical: page.to.split('#')[0] },
    robots: { index: false, follow: true },
    openGraph: {
      url: page.from,
      images: [{ url: image, width: 1200, height: 630 }],
    },
  };
}

/**
 * A page that moved: it sends the reader on at once, to the item its
 * address names or else to its column (by script, and by a refresh with
 * scripts off), and lists its items, each with the anchor an old link may
 * name, leading to the item on the board.
 */
export function Moved({ page }: { page: MovedPage }) {
  const board = page.to.split('#')[0] ?? page.to;
  const items = ROADMAP.filter(item => page.columns.includes(item.status));
  const ids = items.map(item => item.id);
  const go = `(function(){var h=decodeURIComponent(location.hash.slice(1));location.replace(${JSON.stringify(ids)}.indexOf(h)>=0?${JSON.stringify(board)}+'#'+h:${JSON.stringify(page.to)})})()`;
  return (
    <article className='page'>
      <meta httpEquiv='refresh' content={`0; url=${page.to}`} />
      <script
        // biome-ignore lint/security/noDangerouslySetInnerHtml: one fixed line, the address it goes to
        dangerouslySetInnerHTML={{ __html: go }}
      />
      <h1>{page.title}</h1>
      <p className='lead'>
        This page is now part of the <Link href={page.to}>{page.title}</Link>{' '}
        page.
      </p>
      <ul className='moved-items'>
        {items.map(item => (
          <li key={item.id} id={item.id}>
            <Link href={`${board}#${item.id}`}>{item.title}</Link>
          </li>
        ))}
      </ul>
    </article>
  );
}
