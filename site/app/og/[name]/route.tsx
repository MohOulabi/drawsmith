import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ImageResponse } from 'next/og';
import { GALLERY } from '~/gallery/entries';
import { MOVED_PAGES, shareName } from '~/lib/share';
import { SITE } from '~/lib/site';
import { source } from '~/lib/source';

/* The share card, one per page, made when the site is built: the mark,
   the name and the page's title, in Galley's colours and Fustat. */

/** The mark, as the favicon draws it. */
const MARK = `data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><mask id="m"><rect width="16" height="16" fill="#fff"/><rect x="3" y="3" width="3" height="10"/><path d="M6 4H9A3 3 0 0 1 12 7V9A3 3 0 0 1 9 12H9" fill="none" stroke="#000" stroke-width="2"/><path d="M6 12L9.5 9.5V14.5Z"/></mask><rect width="16" height="16" rx="1.5" fill="#191514" mask="url(#m)"/></svg>'
)}`;

const FONTS = join(process.cwd(), '../packages/core/fonts');

/** One card: its title, and the word in its foot. */
interface Card {
  title: string;
  foot: string;
}

/** Every card by file name. */
function cards(): Map<string, Card> {
  const map = new Map<string, Card>([
    ['home.png', { title: SITE.name, foot: 'Diagrams a model can write' }],
    ['home-ar.png', { title: SITE.name, foot: 'Diagrams a model can write' }],
    ['editor.png', { title: 'The editor', foot: 'A demo' }],
    ['examples.png', { title: 'Examples', foot: 'Every capability, working' }],
  ]);
  for (const entry of GALLERY)
    map.set(`examples-${entry.name}.png`, {
      title: entry.title,
      foot: 'Examples',
    });
  for (const page of source.getPages())
    map.set(shareName(page.slugs), { title: page.data.title, foot: 'Docs' });
  for (const moved of MOVED_PAGES)
    map.set(moved.share, { title: moved.title, foot: 'Docs' });
  return map;
}

export const dynamic = 'force-static';

export function generateStaticParams() {
  return [...cards().keys()].map(name => ({ name }));
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ name: string }> }
) {
  const { name } = await params;
  const { title, foot } = cards().get(name) ?? {
    title: SITE.name,
    foot: 'Docs',
  };
  const bold = readFileSync(join(FONTS, 'Fustat-Bold.ttf'));
  const regular = readFileSync(join(FONTS, 'Fustat-Regular.ttf'));
  return new ImageResponse(
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        padding: 72,
        background: '#f8f6f6',
        color: '#191514',
        fontFamily: 'Fustat',
        border: '6px solid #191514',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 24 }}>
        {/* biome-ignore lint/performance/noImgElement: the card is drawn by Next's image renderer, not a page */}
        <img src={MARK} width={72} height={72} alt='' />
        <span style={{ fontSize: 44, fontWeight: 700 }}>{SITE.name}</span>
      </div>
      <div
        style={{
          display: 'flex',
          fontSize: title.length > 28 ? 76 : 92,
          fontWeight: 700,
          lineHeight: 1.05,
          letterSpacing: -1,
        }}
      >
        {title}
      </div>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          fontSize: 28,
          color: '#575150',
          borderTop: '2px solid #191514',
          paddingTop: 20,
        }}
      >
        <span>{foot}</span>
        <span>Beta, before 1.0</span>
      </div>
    </div>,
    {
      width: 1200,
      height: 630,
      fonts: [
        { name: 'Fustat', data: bold, weight: 700, style: 'normal' },
        { name: 'Fustat', data: regular, weight: 400, style: 'normal' },
      ],
    }
  );
}
