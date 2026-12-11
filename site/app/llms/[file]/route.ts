import { llmsParts, partUrl } from '~/lib/markdown/llms';

/* The files of whole pages, one for each part of the docs, written once
   when the site is built: `/llms/<name>.txt`. */

export const dynamic = 'force-static';

export async function generateStaticParams(): Promise<{ file: string }[]> {
  return (await llmsParts()).map(f => ({ file: `${f.name}.txt` }));
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ file: string }> }
): Promise<Response> {
  const { file } = await params;
  const part = (await llmsParts()).find(
    f => partUrl(f.name) === `/llms/${file}`
  );
  if (!part) return new Response('not found', { status: 404 });
  return new Response(part.text, {
    headers: { 'content-type': 'text/plain; charset=utf-8' },
  });
}
