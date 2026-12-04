import { llmsIndex } from '~/lib/markdown/llms';

/* The index of every docs page, each a link to its Markdown, written once
   when the site is built. */

export const dynamic = 'force-static';

export function GET(): Response {
  return new Response(llmsIndex(), {
    headers: { 'content-type': 'text/plain; charset=utf-8' },
  });
}
