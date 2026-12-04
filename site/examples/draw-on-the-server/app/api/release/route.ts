import { renderDiagram } from '@drawsmith/core/render';
import { releaseFlow } from '../../../lib/release-flow';

export async function GET() {
  // [!mark svg:4] [!note light writes the colours into the picture, so it looks right wherever it is shown.]
  const result = await renderDiagram(releaseFlow, {
    colors: 'light',
    title: 'Releasing',
  });
  // [!mark status:3]
  if (result.status !== 'ok') {
    return new Response(`Not drawn: ${result.status}`, { status: 500 });
  }
  return new Response(result.svg, {
    headers: { 'Content-Type': 'image/svg+xml' },
  });
}
