import { join } from 'node:path';
import { renderDiagramPng } from '@drawsmith/export/node';
import { SHIPPING_FLOW } from './shipping-flow';

// [!mark font] [!note A font file in your project, from the folder your server runs in. Text the bundled fonts lack is drawn with it.]
const JAPANESE = join(process.cwd(), 'fonts/NotoSansJP-Regular.ttf');

// [!mark route:21]
export async function GET(request: Request): Promise<Response> {
  const asked = new URL(request.url).searchParams;
  const result = await renderDiagramPng(SHIPPING_FLOW, {
    scale: 2,
    colors: asked.get('colors') === 'dark' ? 'dark' : 'light',
    background: asked.get('background') !== 'none', // [!note ?background=none gives a PNG with see-through ground.]
    fallbackFonts: [JAPANESE], // [!mark fallback] [!note Paths on a server, or the bytes of TrueType, OpenType or WOFF files.]
  });
  if (result.status !== 'ok') {
    const why = result.status === 'error' ? result.message : result.status;
    return new Response(`The diagram could not be drawn: ${why}`, {
      status: 500,
    });
  }
  return new Response(result.png, {
    headers: {
      'content-type': 'image/png',
      'cache-control': 'public, max-age=3600', // [!note The same text always gives the same bytes, so the picture can be cached.]
    },
  });
}
