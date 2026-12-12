import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { coerceDoc, type DiagramDoc } from '@drawsmith/core';
import { toMermaid } from '@drawsmith/core/mermaid/write';
import type { ReactNode } from 'react';
import { EXAMPLES } from '~/examples';
import { LiveExample } from '~/examples/live';
import { drawRelease } from '~/examples/render-svg';
import {
  type ExampleFile,
  type ExampleHost,
  type FileTagName,
  filesOfEntry,
  folderOf,
  isCodeFile,
} from '~/lib/example-files';
import { highlightCode } from '~/lib/highlight';
import { sourceUrl } from '~/lib/site';
import {
  CodeBlockTab,
  CodeBlockTabs,
  CodeBlockTabsList,
  CodeBlockTabsTrigger,
} from './code-block';

const HERE = join(process.cwd(), 'examples');

function languageOf(file: string): string {
  if (file.endsWith('.drawsmith.json')) return 'drawsmith';
  if (file.endsWith('.drawio')) return 'xml';
  if (file.endsWith('.mmd')) return 'mermaid';
  return file.slice(file.lastIndexOf('.') + 1);
}

/** The files of `site/examples` a file imports, by relative path (`./x`)
 *  or by the site's alias (`~/examples/x`), with the extension found. */
function importsOf(file: string): string[] {
  const text = readFileSync(join(HERE, file), 'utf8');
  const found: string[] = [];
  for (const m of text.matchAll(
    /(?:^|\n)\s*(?:import|export)\b[^'"]*?from\s+['"]([^'"]+)['"]|(?:^|\n)\s*import\s+['"]([^'"]+)['"]/g
  )) {
    const spec = m[1] ?? m[2] ?? '';
    const local = spec.startsWith('./')
      ? spec.slice(2)
      : spec.startsWith('~/examples/')
        ? spec.slice('~/examples/'.length)
        : undefined;
    if (!local) continue;
    const name = [local, `${local}.tsx`, `${local}.ts`].find(
      candidate =>
        existsSync(join(HERE, candidate)) &&
        !candidate.endsWith('/') &&
        /\.[a-z]+$/.test(candidate)
    );
    if (name) found.push(name);
  }
  return found;
}

/** Every file an example needs: its own files, then each file of
 *  `site/examples` they import, followed through what those import. */
export function filesOf(files: readonly string[]): string[] {
  const out: string[] = [];
  const visit = (file: string) => {
    if (out.includes(file)) return;
    out.push(file);
    if (isCodeFile(file)) for (const next of importsOf(file)) visit(next);
  };
  for (const file of files) visit(file);
  return out;
}

/** A text notation a document can be written in, for the tab that shows
 *  an example's document in it: its name, the language its code is
 *  coloured as, the function that writes it, and that function's name for
 *  the tab's caption. More notations are more entries here. */
export interface Notation {
  name: string;
  lang: string;
  writer: string;
  write: (doc: DiagramDoc) => string;
}

/** The notations an example's document is shown in, after its files. */
export const NOTATIONS: readonly Notation[] = [
  {
    name: 'Mermaid',
    lang: 'mermaid',
    writer: 'toMermaid',
    write: doc => toMermaid(doc).text,
  },
];

/** A tab of code: its name, the file it shows under `site/examples`
 *  (none for a derived view), its tag and the coloured block. */
export interface CodeTab {
  name: string;
  file?: string;
  tag?: FileTagName | 'stand-in' | undefined;
  block: ReactNode;
}

/** Every file in a folder, by its path inside it. */
function filesUnder(dir: string): string[] {
  return readdirSync(dir).flatMap(name => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return filesUnder(path);
    return [path];
  });
}

/** Every file the entries sharing a folder list, by its path inside it.
 *  A file listed by two of them stops the build. */
function listedInFolder(folder: string): string[] {
  const paths = Object.entries(EXAMPLES)
    .filter(([name, entry]) => entry.folder && folderOf(name, entry) === folder)
    .flatMap(([, entry]) => filesOfEntry(entry).map(f => f.path));
  const twice = paths.filter((p, i) => paths.indexOf(p) !== i);
  if (twice.length)
    throw new Error(
      `example ${folder}: ${twice.join(', ')} is listed by two of its entries`
    );
  return paths;
}

/**
 * The tabs of a folder example (`site/examples/<folder>/`): each file under
 * the path the reader has it at, in the order the entry lists them, with
 * stand-ins last, each with its tag. Every file in the folder is listed by
 * one of the entries that share it (a Vite app's and its Next.js files),
 * and every listed file is there, or the build stops.
 */
export async function folderTabs(
  folder: string,
  files: readonly (string | ExampleFile)[]
): Promise<CodeTab[]> {
  const dir = join(HERE, folder);
  const listed = filesOfEntry({ files });
  const shared = listedInFolder(folder);
  const onDisk = filesUnder(dir).map(p => relative(dir, p));
  const unlisted = onDisk.filter(p => !shared.includes(p));
  const absent = listed.filter(f => !onDisk.includes(f.path));
  if (unlisted.length || absent.length)
    throw new Error(
      `example ${folder}: ${[
        ...unlisted.map(p => `${p} is in the folder and not listed`),
        ...absent.map(f => `${f.path} is listed and not in the folder`),
      ].join(', ')}`
    );
  const tabs: CodeTab[] = [];
  for (const file of listed)
    tabs.push({
      name: file.path,
      file: `${folder}/${file.path}`,
      tag: file.standIn ? 'stand-in' : file.tag,
      block: await highlightCode(
        readFileSync(join(dir, file.path), 'utf8'),
        languageOf(file.path),
        file.path,
        { tag: file.tag, standIn: file.standIn }
      ),
    });
  return tabs;
}

/** The tabs of an example entry, whether it is a folder or files. */
export function tabsOfEntry(
  name: string,
  entry: (typeof EXAMPLES)[string]
): Promise<CodeTab[]> {
  if (entry.folder) return folderTabs(folderOf(name, entry), entry.files);
  return tabsFor(
    entry.files.map(f => (typeof f === 'string' ? f : f.path)),
    entry.doc
  );
}

/** The words in an example's head that say which app its files are for. */
export const HOST_WORDS: Record<ExampleHost, string> = {
  vite: 'React app, Vite',
  next: 'Next.js, code only',
  tanstack: 'TanStack Start, code only',
  server: 'On a server, code only',
  plain: 'Vite, no framework',
};

/**
 * The tabs of an example's code, each named by its file: the files a
 * developer writes first (the component, then what it imports), then the
 * data it reads, then, for an example that draws a document, the same
 * diagram written in each notation of `NOTATIONS`. The first is the one
 * open.
 */
export async function tabsFor(
  files: string[],
  doc?: string,
  notations: readonly Notation[] = NOTATIONS
): Promise<CodeTab[]> {
  const all = filesOf(doc && !files.includes(doc) ? [...files, doc] : files);
  const ordered = [
    ...all.filter(isCodeFile),
    ...all.filter(file => !isCodeFile(file)),
  ];
  const tabs: CodeTab[] = [];
  for (const file of ordered)
    tabs.push({
      name: file,
      file,
      block: await highlightCode(
        readFileSync(join(HERE, file), 'utf8'),
        languageOf(file),
        file
      ),
    });
  if (doc) {
    const read = coerceDoc(
      JSON.parse(readFileSync(join(HERE, doc), 'utf8'))
    ).doc;
    for (const notation of notations)
      tabs.push({
        name: `As ${notation.name}`,
        block: await highlightCode(
          notation.write(read),
          notation.lang,
          `${doc}, written as ${notation.name} by ${notation.writer}`
        ),
      });
  }
  const names = new Set(tabs.map(tab => tab.name));
  if (names.size !== tabs.length)
    throw new Error(
      `two tabs of one example share a name: ${files.join(', ')}`
    );
  return tabs;
}

/** Code in tabs, the first open, with each file's place on GitHub. */
export function CodeTabs({
  tabs,
  label,
  open,
}: {
  tabs: CodeTab[];
  label: string;
  /** The tab open at first, when not the first. */
  open?: string;
}) {
  // A folder example's files are named as the reader's own paths, which
  // are not places in the repository, so only a plain file gets a link.
  const files = tabs.filter(tab => tab.file === tab.name);
  return (
    <>
      <CodeBlockTabs defaultValue={open ?? tabs[0]?.name}>
        <CodeBlockTabsList label={label}>
          {tabs.map(tab => (
            <CodeBlockTabsTrigger key={tab.name} value={tab.name} tag={tab.tag}>
              {tab.name}
            </CodeBlockTabsTrigger>
          ))}
        </CodeBlockTabsList>
        {tabs.map(tab => (
          <CodeBlockTab key={tab.name} value={tab.name}>
            {tab.block}
          </CodeBlockTab>
        ))}
      </CodeBlockTabs>
      {files.length ? (
        <p className='example-files'>
          On GitHub:{' '}
          {files.map((tab, i) => (
            <span key={tab.name}>
              {i > 0 ? ', ' : null}
              <a href={sourceUrl(`site/examples/${tab.file}`)}>{tab.name}</a>
            </span>
          ))}
        </p>
      ) : null}
    </>
  );
}

/**
 * A live example: the component running on the page, a line saying what
 * to try, and under it every file that makes it, read from the very files
 * the page imports, so what is shown is what runs. The component's own
 * file is the tab that opens; `open` names another when the page is about
 * that one (the document, or a notation's tab such as `As Mermaid`). A
 * heavy example (its entry's `heavy`) waits for the reader to ask for it.
 */
export async function Example({ name, open }: { name: string; open?: string }) {
  const entry = EXAMPLES[name];
  if (!entry) throw new Error(`no example is named ${name}`);
  const Server = entry.component;
  const tabs = await tabsOfEntry(name, entry);
  if (open && !tabs.some(tab => tab.name === open))
    throw new Error(`example ${name} has no tab ${open}`);
  if (entry.in) {
    if (Server || entry.live)
      throw new Error(`example ${name} shares a folder and is code only`);
    return (
      <section
        className='example example-files-only'
        aria-label={entry.title}
        data-example={name}
        data-folder={entry.in}
        data-host={entry.host}
      >
        <div className='example-head'>
          <b>{entry.title}</b>
          <span>{HOST_WORDS[entry.host ?? 'next']}</span>
        </div>
        <CodeTabs
          tabs={tabs}
          label={`The code of ${entry.title}`}
          open={open}
        />
      </section>
    );
  }
  return (
    <section
      className='example'
      aria-label={entry.title}
      data-example={name}
      data-opens={open ?? tabs[0]?.name}
      data-open-chosen={open ? '' : undefined}
      data-host={entry.host}
    >
      <div className='example-head'>
        <b>{entry.title}</b>
        <span>
          {entry.host ? `${HOST_WORDS[entry.host]} · ` : null}
          runs {entry.runs}
          {entry.full ? (
            <>
              {' · '}
              <a href={entry.full.href}>{entry.full.label}</a>
            </>
          ) : null}
        </span>
      </div>
      {entry.try ? <p className='example-try'>{entry.try}</p> : null}
      <div className='example-result'>
        {Server ? (
          <Server />
        ) : (
          <LiveExample name={name} onRequest={entry.heavy} />
        )}
      </div>
      <CodeTabs tabs={tabs} label={`The code of ${entry.title}`} open={open} />
    </section>
  );
}

/**
 * Files of `site/examples` shown in tabs with no live result, for code that
 * cannot run on this page (a server route, a page that needs a model). The
 * files are type-checked with the rest, and the first is the one open.
 */
export async function Files({
  names,
  title,
}: {
  names: string[];
  title: string;
}) {
  const tabs = await tabsFor(names);
  return (
    <section
      className='example example-files-only'
      aria-label={title}
      data-files={names.join(' ')}
    >
      <div className='example-head'>
        <b>{title}</b>
        <span>code only</span>
      </div>
      <CodeTabs tabs={tabs} label={`The code of ${title}`} />
    </section>
  );
}

/**
 * The script example, run when the site is built: its code, and the SVG
 * string it returned, put in the page as it came.
 */
export async function RenderedInScript() {
  const svg = await drawRelease();
  const tabs = await tabsFor(['render-svg.ts']);
  return (
    <section
      className='example'
      aria-label='An SVG string from a script'
      data-example='render-svg'
      data-opens='render-svg.ts'
    >
      <div className='example-head'>
        <b>An SVG string from a script</b>
        <span>ran when the page was built</span>
      </div>
      <div
        className='example-result drawn'
        // biome-ignore lint/security/noDangerouslySetInnerHtml: the SVG the example returned, made from text in this repository
        dangerouslySetInnerHTML={{ __html: svg }}
      />
      <CodeTabs tabs={tabs} label='The code of the script' />
    </section>
  );
}
