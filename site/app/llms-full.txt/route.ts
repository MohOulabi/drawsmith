import { llmsFull } from '~/lib/markdown/llms';

/* Every docs page's Markdown in one file, in the index's order, written
   once when the site is built. */

export const dynamic = 'force-static';

export async function GET(): Promise<Response> {
  return new Response(await llmsFull(), {
    headers: { 'content-type': 'text/plain; charset=utf-8' },
  });
}
