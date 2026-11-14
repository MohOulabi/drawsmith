import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/*
 * The design system's registry, served by the site: every JSON file the
 * registry's own build wrote (`bun run --cwd registry build:registry`, which
 * the site's `build` runs first) is copied to `/r/<name>.json` when the site
 * is built, so the shadcn command lines in the docs reach it here. A build
 * without the registry's files stops with a message, never with an empty
 * `/r`.
 */

const BUILT = join(process.cwd(), '../registry/dist/r');

export const dynamic = 'force-static';

/** The registry's built files, by name. Throws when there are none. */
function files(): string[] {
  const names = existsSync(BUILT)
    ? readdirSync(BUILT).filter(name => name.endsWith('.json'))
    : [];
  if (
    !names.includes('lineweight.json') ||
    !names.includes('whole-editor.json')
  )
    throw new Error(
      'The registry is not built: run `bun run --cwd registry build:registry` (the site’s own build does) before building the site.'
    );
  return names;
}

export function generateStaticParams(): { file: string }[] {
  return files().map(file => ({ file }));
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ file: string }> }
): Promise<Response> {
  const { file } = await params;
  if (!files().includes(file))
    return new Response('not found', { status: 404 });
  // Read and written again as JSON, so a file that does not parse stops
  // the build here.
  const item: unknown = JSON.parse(readFileSync(join(BUILT, file), 'utf8'));
  return new Response(`${JSON.stringify(item, null, 2)}\n`, {
    headers: { 'content-type': 'application/json' },
  });
}
