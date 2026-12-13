import '../../docs/docs-pages.css';
import '../examples.css';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { BetaNote, Masthead } from '~/components/docs-frame';
import { type CodeTab, CodeTabs, tabsOfEntry } from '~/components/example';
import { EXAMPLES } from '~/examples';
import { LiveExample } from '~/examples/live';
import { appTabs, WallMade } from '~/gallery/app-code';
import { AppFrame } from '~/gallery/app-frame';
import {
  GALLERY,
  type GalleryEntry,
  GROUPS,
  galleryEntry,
  galleryGroup,
} from '~/gallery/entries';
import {
  docsTitle,
  galleryMetadata,
  githubUrl,
  installLinesOf,
  needsOfEntry,
} from '~/gallery/packages';
import { highlightCode } from '~/lib/highlight';

export const dynamicParams = false;

export function generateStaticParams() {
  return GALLERY.map(entry => ({ name: entry.name }));
}

type Params = { params: Promise<{ name: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const entry = galleryEntry((await params).name);
  if (!entry) return {};
  return galleryMetadata(
    `/examples/${entry.name}`,
    entry.title,
    entry.proves,
    `/og/examples-${entry.name}.png`
  );
}

/** The code of an entry, whether it runs a docs' example or is a whole
 *  app. */
function tabsOf(entry: GalleryEntry): Promise<CodeTab[]> {
  if (entry.app) return appTabs(entry.app);
  const example = EXAMPLES[entry.example ?? ''];
  if (!(entry.example && example))
    throw new Error(`no example is named ${entry.example}`);
  return tabsOfEntry(entry.example, example);
}

/** What runs on the page: the docs' example, or the whole app in a
 *  frame with a link to it on its own page. */
function Stage({ entry }: { entry: GalleryEntry }) {
  if (entry.app?.page)
    return (
      <div className='gallery-stage app-stage' data-example={entry.name}>
        <a className='app-page' href={entry.app.path}>
          <span className='gallery-picture'>
            {(['light', 'dark'] as const).map(mode => (
              // biome-ignore lint/performance/noImgElement: a static export serves pictures as files, with no image service
              <img
                key={mode}
                className={`gallery-shot-${mode}`}
                src={`/gallery/${entry.name}-${mode}.webp`}
                alt=''
                width={1440}
                height={900}
                decoding='async'
              />
            ))}
          </span>
          <span className='app-page-open'>Open it on a page of its own</span>
        </a>
      </div>
    );
  if (entry.app) {
    const { path, view } = entry.app;
    const href = view ? `${path}?demo=${encodeURIComponent(view)}` : path;
    return (
      <div className='gallery-stage app-stage' data-example={entry.name}>
        <AppFrame
          path={href}
          name={entry.name}
          title={`${entry.title}, live`}
          className='app-frame-tall'
        />
        <p className='app-stage-foot'>
          <a href={href}>Open it on a page of its own</a>
        </p>
      </div>
    );
  }
  const example = EXAMPLES[entry.example ?? ''];
  const Server = example?.ownCode ? undefined : example?.component;
  return (
    <div className='gallery-stage' data-example={entry.example}>
      {Server ? <Server /> : <LiveExample name={entry.example ?? ''} />}
    </div>
  );
}

export default async function Page({ params }: Params) {
  const entry = galleryEntry((await params).name);
  if (!entry) notFound();
  const group = GROUPS.find(g => g.id === entry.group);
  const siblings = galleryGroup(entry.group);
  const at = siblings.indexOf(entry);
  const previous = siblings[at - 1];
  const next = siblings[at + 1];
  const tabs = await tabsOf(entry);
  const install = await highlightCode(installLinesOf(entry), 'sh');
  const { packages } = needsOfEntry(entry);
  return (
    <>
      <Masthead />
      <BetaNote />
      <main id='main' className='gallery gallery-page'>
        <nav className='gallery-crumbs' aria-label='Breadcrumb'>
          <Link href='/examples'>Examples</Link>
          <span aria-hidden='true'>/</span>
          <Link href={`/examples#${entry.group}`}>{group?.title}</Link>
        </nav>
        <h1>{entry.title}</h1>
        <p className='lead'>{entry.proves}</p>
        <Stage entry={entry} />
        <div className='gallery-about'>
          <div className='gallery-main'>
            <h2>Try it</h2>
            <p>{entry.tryThis}</p>
            <details className='gallery-code'>
              <summary>Show code</summary>
              <CodeTabs tabs={tabs} label={`The code of ${entry.title}`} />
            </details>
          </div>
          <aside className='gallery-side' aria-label='About this example'>
            <a className='button-link' href={githubUrl(entry)}>
              Open on GitHub
            </a>
            <h2>Packages</h2>
            <p className='gallery-tags'>
              {packages.map(p => (
                <span key={p}>{p}</span>
              ))}
            </p>
            {install}
            <h2>Read more</h2>
            <ul>
              {entry.docs.map(href => (
                <li key={href}>
                  <Link href={href}>{docsTitle(href)}</Link>
                </li>
              ))}
            </ul>
          </aside>
        </div>
        {entry.name === 'wall' ? <WallMade /> : null}
        <nav className='pager' aria-label={`More in ${group?.title}`}>
          {previous ? (
            <Link href={`/examples/${previous.name}`} rel='prev'>
              <span>Previous</span>
              <b>{previous.title}</b>
            </Link>
          ) : (
            <span />
          )}
          {next ? (
            <Link href={`/examples/${next.name}`} rel='next' className='next'>
              <span>Next</span>
              <b>{next.title}</b>
            </Link>
          ) : null}
        </nav>
      </main>
    </>
  );
}
