import { llmsIndex } from '~/lib/markdown/llms';

/* The index of every docs page, each a link to its Markdown, written once
   when the site is built. */

export const dynamic = 'force-static';

export async function GET(): Promise<Response> {
  return new Response(await llmsIndex(), {
    headers: { 'content-type': 'text/plain; charset=utf-8' },
  });
}
