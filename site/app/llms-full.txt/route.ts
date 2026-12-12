import { llmsFull } from '~/lib/markdown/llms';

/* Every docs page in one file, in the sidebar's order, written once when
   the site is built. */

export const dynamic = 'force-static';

export async function GET(): Promise<Response> {
  return new Response((await llmsFull()).text, {
    headers: { 'content-type': 'text/plain; charset=utf-8' },
  });
}
