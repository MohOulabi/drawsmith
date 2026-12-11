import { markdownUrl } from '~/lib/markdown/address';
import {
  navPackages,
  packageIndex,
  packageIndexUrl,
} from '~/lib/markdown/llms';
import {
  markdownPages,
  pageAtMarkdown,
  pageMarkdown,
} from '~/lib/markdown/page';

/*
 * Each docs page's Markdown, and each package's index of its pages, made
 * when the site is built. Next writes them under `/markdown`, and the
 * site's build moves them beside the pages they belong to
 * (`scripts/place-markdown.ts`): `/docs/learn/install.md`,
 * `/docs/reference/core/llms.txt`. A docs page's own route takes every
 * address under `/docs`, so these cannot be made there.
 */

export const dynamic = 'force-static';

/** Every address made here, as it is served once moved. */
function addresses(): string[] {
  return [
    ...markdownPages().map(p => markdownUrl(p.url)),
    ...navPackages().map(packageIndexUrl),
  ];
}

export function generateStaticParams(): { path: string[] }[] {
  return addresses().map(address => ({
    path: address.slice(1).split('/'),
  }));
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ path: string[] }> }
): Promise<Response> {
  const { path } = await params;
  const address = `/${path.join('/')}`;
  const pkg = navPackages().find(p => packageIndexUrl(p) === address);
  if (pkg)
    return new Response(await packageIndex(pkg), {
      headers: { 'content-type': 'text/plain; charset=utf-8' },
    });
  const page = pageAtMarkdown(address);
  if (!page) return new Response('not found', { status: 404 });
  return new Response(await pageMarkdown(page), {
    headers: { 'content-type': 'text/markdown; charset=utf-8' },
  });
}
