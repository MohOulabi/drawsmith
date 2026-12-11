import '../docs/docs-pages.css';
import './examples.css';
import type { Metadata } from 'next';
import Link from 'next/link';
import { BetaNote, Masthead } from '~/components/docs-frame';
import { AppFrame } from '~/gallery/app-frame';
import { GALLERY, GROUPS, galleryGroup, LEAD } from '~/gallery/entries';
import { GalleryFilter } from '~/gallery/filter';
import { galleryMetadata, needsOfEntry } from '~/gallery/packages';

const INTRO =
  'Every capability, working. Open one to try it, read its code and find the docs that explain it.';

export const metadata: Metadata = galleryMetadata(
  '/examples',
  'Examples',
  INTRO,
  '/og/examples.png'
);

/** One card: pictures of the example in light and dark (taken from its
 *  page by `scripts/gallery-pictures.ts`), its title, what it proves and
 *  the packages it uses, all one link to its page. */
function Card({ name }: { name: string }) {
  const entry = GALLERY.find(e => e.name === name);
  if (!entry) return null;
  const { packages, registry } = needsOfEntry(entry);
  return (
    <li className='gallery-card'>
      <Link href={`/examples/${entry.name}`}>
        <span className='gallery-picture'>
          {(['light', 'dark'] as const).map(mode => (
            // biome-ignore lint/performance/noImgElement: a static export serves pictures as files, with no image service
            <img
              key={mode}
              className={`gallery-shot-${mode}`}
              src={`/gallery/${entry.name}-${mode}.webp`}
              alt=''
              width={720}
              height={450}
              loading='lazy'
              decoding='async'
            />
          ))}
        </span>
        <span className='gallery-card-text'>
          <span className='gallery-card-title'>{entry.title}</span>
          <span className='gallery-card-proves'>{entry.proves}</span>
          <span className='gallery-tags'>
            {packages.map(p => (
              <span key={p}>{p.replace('@drawsmith/', '')}</span>
            ))}
            {registry ? <span>editor</span> : null}
          </span>
        </span>
      </Link>
    </li>
  );
}

/** The lead piece, large and live above the groups: its title and
 *  sentence, links to its page and to it on a page of its own, and the
 *  app itself in a frame that loads once the page has. */
function Lead() {
  if (!LEAD?.app) return null;
  return (
    <section
      className='gallery-lead'
      aria-labelledby='gallery-lead-title'
      data-gallery-lead={LEAD.name}
    >
      <div className='gallery-lead-head'>
        <h2 id='gallery-lead-title'>
          <Link className='gallery-lead-title' href={`/examples/${LEAD.name}`}>
            {LEAD.title}
          </Link>
        </h2>
        <p>{LEAD.proves} Pick a look or the language, or open a card.</p>
        <p className='gallery-lead-links'>
          <Link href={`/examples/${LEAD.name}#how-it-is-made`}>
            How it is made
          </Link>
          <a href={LEAD.app.path}>Open it on a page of its own</a>
        </p>
      </div>
      <AppFrame
        path={LEAD.app.path}
        name={LEAD.name}
        title={`${LEAD.title}, live`}
      />
    </section>
  );
}

export default function Page() {
  return (
    <>
      <Masthead />
      <BetaNote />
      <main id='main' className='gallery'>
        <header className='gallery-head'>
          <h1>Examples</h1>
          <p className='lead'>{INTRO}</p>
        </header>
        <Lead />
        <GalleryFilter groups={GROUPS} />
        {GROUPS.map(group => (
          <section
            key={group.id}
            id={group.id}
            data-gallery-group={group.id}
            aria-labelledby={`${group.id}-title`}
            className='gallery-group'
          >
            <div className='gallery-group-head'>
              <h2 id={`${group.id}-title`}>{group.title}</h2>
              <p>{group.intro}</p>
            </div>
            <ul className='gallery-cards'>
              {galleryGroup(group.id).map(entry => (
                <Card key={entry.name} name={entry.name} />
              ))}
            </ul>
          </section>
        ))}
      </main>
    </>
  );
}
