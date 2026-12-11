import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { ReactNode } from 'react';
import type { CodeTab } from '~/components/example';
import { Source } from '~/components/source';
import { highlightCode } from '~/lib/highlight';
import type { GalleryApp } from './entries';

/** The repository's root, from the site's folder. */
const ROOT = join(process.cwd(), '..');

/** The tabs of a whole app's code: each file it lists, whole, read from
 *  its folder when the site is built, so the page shows what runs. */
export async function appTabs(app: GalleryApp): Promise<CodeTab[]> {
  const tabs: CodeTab[] = [];
  for (const file of app.files)
    tabs.push({
      name: file,
      block: await highlightCode(
        readFileSync(join(ROOT, app.folder, file), 'utf8'),
        file.slice(file.lastIndexOf('.') + 1),
        `${app.folder}/${file}`
      ),
    });
  return tabs;
}

/** One point of how an app is made: a heading, a sentence or two, and
 *  the lines of its own files that do it. */
function Point({
  title,
  children,
  code,
}: {
  title: string;
  children: ReactNode;
  code: ReactNode;
}) {
  return (
    <li className='made-point'>
      <div className='made-words'>
        <h3>{title}</h3>
        {children}
      </div>
      <div className='made-code'>{code}</div>
    </li>
  );
}

/** Where the wall's files are, from the repository's root. */
const WALL = 'examples/wall/src';

/**
 * How the wall is made, point by point, each with the lines that do it
 * read from the wall's own files when the site is built: a line that
 * moves moves here too, and one that goes stops the build.
 */
export function WallMade() {
  return (
    <section
      className='made'
      id='how-it-is-made'
      aria-labelledby='how-it-is-made-title'
    >
      <h2 id='how-it-is-made-title'>How it is made</h2>
      <p className='made-lead'>
        Fifteen cards are written once as data in <code>cards.ts</code>. Every
        look and both languages come from the few lines below.
      </p>
      <ol className='made-points'>
        <Point
          title='One theme object per look'
          code={
            <Source
              file={`${WALL}/wall/looks.ts`}
              from='/** Deep navy'
              to='^});'
            />
          }
        >
          <p>
            Each look is one theme made with <code>createTheme</code>. The
            documents are the same in every look. Only the theme changes.
          </p>
        </Point>
        <Point
          title='The palette as data'
          code={
            <Source
              file={`${WALL}/poster/app.tsx`}
              from='function chromeOf'
              to='^}'
            />
          }
        >
          <p>
            The documents name colours by role, such as <code>emerald</code> for
            the accent. The poster reads the same palette through{' '}
            <code>themeSwatches</code> to colour its own panels, so a look is
            the theme and nothing more.
          </p>
        </Point>
        <Point
          title='One font per look'
          code={
            <Source
              file={`${WALL}/wall/looks.ts`}
              from='const BASE: ThemeOverrides'
              to='^  },'
            />
          }
        >
          <p>
            The theme names the font every box, line label and frame title is
            set in. The documents never name it, and the engine measures each
            word in the face it is drawn in, so no label is cut short.
          </p>
        </Point>
        <Point
          title='Frames with room inside'
          code={
            <Source
              file={`${WALL}/wall/documents.ts`}
              from='/** The room a card'
              to='const ROOM'
            />
          }
        >
          <p>
            In the editor each card sits in a frame. The frame asks for its room
            once, and the library fits it round the card with that room, again
            after every move.
          </p>
        </Point>
        <Point
          title='Dashes from the document'
          code={
            <Source
              file={`${WALL}/wall/documents.ts`}
              from='/** A step that is planned'
              to='const PLANNED'
            />
          }
        >
          <p>
            A planned step says <code>dash: true</code> and nothing more. The
            theme gives the dash, so the outline is broken the same way as a
            dashed line beside it, in every look and every export.
          </p>
        </Point>
      </ol>
    </section>
  );
}
