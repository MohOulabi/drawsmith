import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { coerceDoc, type DiagramDoc } from '@drawsmith/core';
import { toMermaid } from '@drawsmith/core/mermaid/write';
import type { ReactNode } from 'react';
import { EXAMPLES } from '~/examples';
import { LiveExample } from '~/examples/live';
import { drawRelease } from '~/examples/render-svg';
import { isCodeFile } from '~/lib/example-files';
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

/** A tab of code: its name, the file it shows (none for a derived view)
 *  and the coloured block. */
export interface CodeTab {
  name: string;
  file?: string;
  block: ReactNode;
}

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
  const files = tabs.filter(tab => tab.file);
  return (
    <>
      <CodeBlockTabs defaultValue={open ?? tabs[0]?.name}>
        <CodeBlockTabsList label={label}>
          {tabs.map(tab => (
            <CodeBlockTabsTrigger key={tab.name} value={tab.name}>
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
  const tabs = await tabsFor(entry.files, entry.doc);
  if (open && !tabs.some(tab => tab.name === open))
    throw new Error(`example ${name} has no tab ${open}`);
  return (
    <section
      className='example'
      aria-label={entry.title}
      data-example={name}
      data-opens={open ?? tabs[0]?.name}
      data-open-chosen={open ? '' : undefined}
    >
      <div className='example-head'>
        <b>{entry.title}</b>
        <span>runs {entry.runs}</span>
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
