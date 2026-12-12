import '../docs/docs-pages.css';
import './examples.css';
import type { Metadata } from 'next';
import Link from 'next/link';
import { BetaNote, Masthead } from '~/components/docs-frame';
import { GALLERY, GROUPS, galleryGroup } from '~/gallery/entries';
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
 *  the packages it uses, all one link to its page. The cards of the
 *  group at the top of the page load their pictures at once. */
function Card({ name, first }: { name: string; first?: boolean }) {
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
              loading={first ? 'eager' : 'lazy'}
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
        <GalleryFilter groups={GROUPS} />
        {GROUPS.map(group => (
          <section
            key={group.id}
            id={group.id}
            data-gallery-group={group.id}
            aria-labelledby={`${group.id}-title`}
            className={`gallery-group${group.id === 'apps' ? ' gallery-group-large' : ''}`}
          >
            <div className='gallery-group-head'>
              <h2 id={`${group.id}-title`}>{group.title}</h2>
              <p>{group.intro}</p>
              <span className='gallery-group-count'>
                {galleryGroup(group.id).length}
              </span>
            </div>
            <ul className='gallery-cards'>
              {galleryGroup(group.id).map(entry => (
                <Card
                  key={entry.name}
                  name={entry.name}
                  first={group.id === 'apps'}
                />
              ))}
            </ul>
          </section>
        ))}
      </main>
    </>
  );
}
