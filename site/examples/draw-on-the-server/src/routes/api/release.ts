import { renderDiagram } from '@drawsmith/core/render';
import { createFileRoute } from '@tanstack/react-router';
import { releaseFlow } from '../../../lib/release-flow';

// [!mark svg:18] [!note A route with server handlers and no component answers with a Response of its own.]
export const Route = createFileRoute('/api/release')({
  server: {
    handlers: {
      GET: async () => {
        const result = await renderDiagram(releaseFlow, {
          colors: 'light',
          title: 'Releasing',
        });
        if (result.status !== 'ok') {
          return new Response(`Not drawn: ${result.status}`, { status: 500 });
        }
        return new Response(result.svg, {
          headers: { 'Content-Type': 'image/svg+xml' },
        });
      },
    },
  },
});
