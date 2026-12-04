/*
 * Reading a font file wherever the code runs: a path or a `file:` URL
 * through the file system where there is one (Node, Bun, Deno), and any
 * other URL through `fetch` (pages, workers, and servers too).
 */

/* Read only on runtimes with a file system, and kept from bundlers,
   which would otherwise try to bundle it for a page. */
const FS_PROMISES: string = 'node:fs/promises';

interface FileSystem {
  readFile(path: string | URL): Promise<Uint8Array>;
}

let fs: Promise<FileSystem | undefined> | undefined;

/** Node's own way to a built-in module, which no bundler rewrites
 *  (Node 20.16 and 22.3 on, Bun, Deno). */
interface BuiltIns {
  getBuiltinModule?(name: string): unknown;
}

function fileSystem(): Promise<FileSystem | undefined> {
  /* A server bundle (Next.js's webpack and Turbopack) cannot import a
     module whose name it cannot see, so the built-in is asked for first. */
  const process = (globalThis as { process?: BuiltIns }).process;
  const builtIn = process?.getBuiltinModule?.(FS_PROMISES) as
    | FileSystem
    | undefined;
  fs ??= builtIn
    ? Promise.resolve(builtIn)
    : import(FS_PROMISES).then(
        m => m as FileSystem,
        () => undefined
      );
  return fs;
}

/** Whether `source` names a URL rather than a path. */
function isUrl(source: string): boolean {
  return /^[a-z][a-z0-9+.-]*:/i.test(source) && !/^[a-z]:[\\/]/i.test(source);
}

/**
 * The bytes of a font file at `source`: a path, a `file:` URL, or a URL
 * to fetch; in a page, a name with no scheme is fetched from beside the
 * page. `who` starts the message when it cannot be read.
 */
export async function readFontSource(
  source: string | URL,
  who: string
): Promise<Uint8Array> {
  // in a page, a name with no scheme is a URL beside the page
  const page = (globalThis as { location?: { href: string } }).location;
  const url =
    source instanceof URL
      ? source
      : isUrl(source)
        ? new URL(source)
        : page
          ? new URL(source, page.href)
          : undefined;
  if (url === undefined || url.protocol === 'file:') {
    const files = await fileSystem();
    if (!files)
      throw new Error(
        `${who}: the font ${String(source)} is a file, which cannot be read here; give its bytes or a URL`
      );
    return new Uint8Array(await files.readFile(url ?? (source as string)));
  }
  const response = await fetch(url);
  if (!response.ok)
    throw new Error(
      `${who}: the font ${url.href} could not be fetched (${response.status})`
    );
  return new Uint8Array(await response.arrayBuffer());
}
