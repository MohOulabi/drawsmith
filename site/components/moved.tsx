import type { Metadata } from 'next';
import Link from 'next/link';
import type { MovedAddress } from '~/lib/moved';
import { ROADMAP } from '~/lib/roadmap';
import { shareName } from '~/lib/share';
import { source } from '~/lib/source';
import { oldReferenceAnchors } from './reference-area';

/** The page an old address leads to, for its title and share image. */
function target(moved: MovedAddress) {
  const path = moved.to.split('#')[0] ?? moved.to;
  const slugs = path
    .replace(/^\/docs\/?/, '')
    .split('/')
    .filter(Boolean);
  const page = source.getPage(slugs);
  if (!page) throw new Error(`${moved.from} leads to ${moved.to}, no page`);
  return { page, path, slugs };
}

/** Every old anchor that lands somewhere other than the same id on the
 *  new page, each to the address it lands at. */
export function anchorsOf(moved: MovedAddress): Record<string, string> {
  const { path } = target(moved);
  const out: Record<string, string> = {};
  if (moved.reference) Object.assign(out, oldReferenceAnchors(moved.reference));
  for (const item of ROADMAP)
    if (moved.roadmap?.includes(item.status))
      out[item.id] = `${path}#${item.id}`;
  for (const [id, to] of Object.entries(moved.anchors ?? {}))
    out[id] = to.startsWith('#') ? `${path}${to}` : to;
  return out;
}

/** What an old address says to a search engine: where the page is now,
 *  and not to list the old address. */
export function movedMetadata(moved: MovedAddress): Metadata {
  const { page, path, slugs } = target(moved);
  const image = `/og/${shareName(slugs)}`;
  return {
    title: page.data.title,
    description: `This page is now at ${path}.`,
    alternates: { canonical: path },
    robots: { index: false, follow: true },
    openGraph: {
      url: moved.from,
      images: [{ url: image, width: 1200, height: 630 }],
    },
  };
}

/**
 * The page at an old address: it sends the reader on at once to the new
 * one, with the anchor the address named (by script, and by a refresh
 * with scripts off), and says where the page is now.
 */
export function Forward({ moved }: { moved: MovedAddress }) {
  const { page } = target(moved);
  const anchors = anchorsOf(moved);
  const keep = !moved.to.includes('#');
  const go = `(function(){var m=${JSON.stringify(anchors)};var h=decodeURIComponent(location.hash.slice(1));location.replace(m[h]||${JSON.stringify(moved.to)}+(${keep}&&h?'#'+encodeURIComponent(h):''))})()`;
  return (
    <article
      className='page'
      data-moved-to={moved.to}
      data-moved-anchors={JSON.stringify(anchors)}
    >
      <meta httpEquiv='refresh' content={`0; url=${moved.to}`} />
      <script
        // biome-ignore lint/security/noDangerouslySetInnerHtml: one fixed line, the address the old one leads to
        dangerouslySetInnerHTML={{ __html: go }}
      />
      <h1>{page.data.title}</h1>
      <p className='lead'>
        This page has moved to <Link href={moved.to}>{page.data.title}</Link>.
      </p>
    </article>
  );
}
