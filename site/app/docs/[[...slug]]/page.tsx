import { findNeighbour } from 'fumadocs-core/page-tree';
import type { TableOfContents } from 'fumadocs-core/toc';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { mdxComponents, slugOf } from '~/components/mdx';
import { OnThisPage, PageAnchors } from '~/components/toc';
import { COMING_SOON } from '~/lib/coming-soon';
import { readPackages } from '~/lib/packages';
import { shareName } from '~/lib/share';
import { SITE, sourceUrl } from '~/lib/site';
import { type DocsPage, source } from '~/lib/source';

interface Props {
  params: Promise<{ slug?: string[] }>;
}

/* Pages whose headings a component makes when the site is built, rather
   than the MDX, list them here so "on this page" has them too. */
function madeHeadings(page: DocsPage): TableOfContents {
  if (page.url === '/docs/coming-soon')
    return COMING_SOON.map(g => ({
      title: g.title,
      url: `#${slugOf(g.title)}`,
      depth: 2,
    }));
  if (page.url === '/docs/reference/packages')
    return readPackages().map(p => ({
      title: p.name,
      url: `#${slugOf(p.name)}`,
      depth: 2,
    }));
  return [];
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
    value: <Link href='/docs/reference/compatibility'>Beta, before 1.0</Link>,
  });
  out.push({ label: 'Licence', value: 'MIT' });
  return out;
}

/** The section a page is listed under in the sidebar. */
function sectionOf(url: string): string | undefined {
  let section: string | undefined;
  for (const node of source.getPageTree().children) {
    if (node.type === 'separator') section = String(node.name ?? '');
    else if (node.type === 'page' && node.url === url) return section;
  }
  return undefined;
}

export default async function Page({ params }: Props) {
  const { slug } = await params;
  const page = source.getPage(slug);
  if (!page) notFound();
  const Body = page.data.body;
  const toc = [...page.data.toc, ...madeHeadings(page)];
  const section = sectionOf(page.url);
  const { previous, next } = findNeighbour(source.getPageTree(), page.url);
  return (
    <PageAnchors toc={toc}>
      <article className='page'>
        <nav className='crumbs' aria-label='Breadcrumb'>
          <ol>
            <li>
              <Link href='/docs'>Docs</Link>
            </li>
            {section ? <li>{section}</li> : null}
            <li aria-current='page'>{page.data.title}</li>
          </ol>
        </nav>
        <h1>{page.data.title}</h1>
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

export function generateStaticParams() {
  return source.generateParams();
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const page = source.getPage(slug);
  if (!page) notFound();
  const image = `/og/${shareName(slug)}`;
  return {
    title: page.data.title,
    description: page.data.description,
    alternates: { canonical: page.url },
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
