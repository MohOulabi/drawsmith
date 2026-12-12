import type { TableOfContents } from 'fumadocs-core/toc';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { mdxComponents } from '~/components/mdx';
import { Forward, movedMetadata } from '~/components/moved';
import { PageMenu } from '~/components/page-menu';
import { OnThisPage, PageAnchors } from '~/components/toc';
import { isHidden } from '~/lib/hidden';
import { markdownUrl } from '~/lib/markdown/address';
import { MOVED, movedFrom } from '~/lib/moved';
import { neighboursOf, placeOf } from '~/lib/nav';
import { madeReferenceHeadings } from '~/lib/reference/headings';
import { ROADMAP_COLUMNS } from '~/lib/roadmap';
import { shareName } from '~/lib/share';
import { SITE, sourceUrl } from '~/lib/site';
import { type DocsPage, source } from '~/lib/source';

interface Props {
  params: Promise<{ slug?: string[] }>;
}

/* Pages whose headings a component makes when the site is built, rather
   than the MDX, list them here so "on this page" has them too. */
function madeHeadings(page: DocsPage): TableOfContents {
  if (page.url === '/docs/roadmap')
    return ROADMAP_COLUMNS.map(c => ({
      title: c.title,
      url: `#${c.id}`,
      depth: 2,
    }));
  return madeReferenceHeadings(page.url);
}

/** The plain facts at the head of a page, two to a row. */
function facts(page: DocsPage): { label: string; value: ReactNode }[] {
  const out: { label: string; value: ReactNode }[] = [];
  const packages = page.data.packages ?? [];
  if (packages.length)
    out.push({
      label: 'Packages',
      value: packages.map((name, i) => (
        <span key={name}>
          {i > 0 ? ', ' : null}
          <code>{name}</code>
        </span>
      )),
    });
  if (page.data.runs) out.push({ label: 'Runs', value: page.data.runs });
  out.push({
    label: 'Status',
    value: 'Beta, before 1.0',
  });
  out.push({ label: 'Licence', value: 'MIT' });
  return out;
}

/** The links above a page's title: the docs, its area and the group of
 *  the sidebar it is in. */
function crumbsOf(url: string): { name: string; url?: string }[] {
  const place = placeOf(url);
  if (!place || url === '/docs') return [];
  const out: { name: string; url?: string }[] = [
    { name: place.area.title, url: place.area.url },
  ];
  if (place.section) out.push({ name: place.section });
  return out;
}

export default async function Page({ params }: Props) {
  const { slug } = await params;
  const page = source.getPage(slug);
  if (!page) {
    const moved = movedFrom(addressOf(slug));
    if (moved) return <Forward moved={moved} />;
    notFound();
  }
  const Body = page.data.body;
  const toc = [...page.data.toc, ...madeHeadings(page)];
  const crumbs = crumbsOf(page.url);
  const { previous, next } = neighboursOf(page.url);
  return (
    <PageAnchors toc={toc}>
      <article className='page'>
        <nav className='crumbs' aria-label='Breadcrumb'>
          <ol>
            <li>
              <Link href='/docs'>Docs</Link>
            </li>
            {crumbs.map(crumb => (
              <li key={crumb.name}>
                {crumb.url ? (
                  <Link href={crumb.url}>{crumb.name}</Link>
                ) : (
                  crumb.name
                )}
              </li>
            ))}
            <li aria-current='page'>{page.data.title}</li>
          </ol>
        </nav>
        <div className='page-title'>
          <h1>{page.data.title}</h1>
          <PageMenu
            path={markdownUrl(page.url)}
            markdown={`${SITE.url}${markdownUrl(page.url)}`}
          />
        </div>
        {page.data.description ? (
          <p className='lead'>{page.data.description}</p>
        ) : null}
        <dl className='title-block'>
          {facts(page).map((fact, i, all) => (
            <div
              key={fact.label}
              className={
                all.length % 2 === 1 && i === all.length - 1
                  ? 'whole'
                  : i % 2 === 1
                    ? 'end'
                    : undefined
              }
            >
              <dt>{fact.label}</dt>
              <dd>{fact.value}</dd>
            </div>
          ))}
        </dl>
        <div className='prose'>
          <Body components={mdxComponents()} />
        </div>
        <nav className='pager' aria-label='Pages'>
          {previous ? (
            <Link href={previous.url}>
              <span>Previous</span>
              <b>{previous.name}</b>
            </Link>
          ) : null}
          {next ? (
            <Link href={next.url} className='next'>
              <span>Next</span>
              <b>{next.name}</b>
            </Link>
          ) : null}
        </nav>
      </article>
      <OnThisPage
        toc={toc}
        edit={sourceUrl(`site/content/docs/${page.path}`)}
      />
    </PageAnchors>
  );
}

/** The address a slug is served at. */
function addressOf(slug: string[] | undefined): string {
  return ['/docs', ...(slug ?? [])].join('/');
}

/** Every page, and every old address, which leads on to its page. */
export function generateStaticParams() {
  return [
    ...source.generateParams(),
    ...MOVED.map(m => ({ slug: m.from.split('/').slice(2) })),
  ];
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const page = source.getPage(slug);
  if (!page) {
    const moved = movedFrom(addressOf(slug));
    if (moved) return movedMetadata(moved);
    notFound();
  }
  const image = `/og/${shareName(slug)}`;
  return {
    title: page.data.title,
    description: page.data.description,
    robots: isHidden(page.url) ? { index: false, follow: false } : undefined,
    alternates: {
      canonical: page.url,
      // The page as Markdown, for a reader that wants the text alone.
      types: { 'text/markdown': markdownUrl(page.url) },
    },
    openGraph: {
      type: 'article',
      siteName: SITE.name,
      title: page.data.title,
      description: page.data.description,
      url: page.url,
      images: [{ url: image, width: 1200, height: 630 }],
    },
    twitter: {
      card: 'summary_large_image',
      title: page.data.title,
      description: page.data.description,
      images: [image],
    },
  };
}
