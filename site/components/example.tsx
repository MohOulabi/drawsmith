import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { coerceDoc } from '@drawsmith/core';
import { toMermaid } from '@drawsmith/core/mermaid/write';
import type { ReactNode } from 'react';
import { EXAMPLES } from '~/examples';
import { LiveExample } from '~/examples/live';
import { drawRelease } from '~/examples/render-svg';
import { highlightCode } from '~/lib/highlight';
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

/** A tab of code: its name and the coloured block. */
export interface CodeTab {
  name: string;
  block: ReactNode;
}

/** The tabs of an example's code: its document and the same diagram as
 *  Mermaid when it draws one, then each of its files. */
export async function tabsFor(
  files: string[],
  doc?: string
): Promise<CodeTab[]> {
  const tabs: CodeTab[] = [];
  if (doc) {
    const text = readFileSync(join(HERE, doc), 'utf8');
    tabs.push({
      name: 'Document',
      block: await highlightCode(text, 'drawsmith', doc),
    });
    const written = toMermaid(coerceDoc(JSON.parse(text)).doc);
    tabs.push({
      name: 'Mermaid',
      block: await highlightCode(
        written.text,
        'mermaid',
        'the same diagram, written by toMermaid'
      ),
    });
  }
  // One component file is the "React" tab. Several are told apart by
  // their file names, since a tab is chosen by its name.
  const components = files.filter(file => file.endsWith('.tsx')).length;
  for (const file of files)
    tabs.push({
      name: file.endsWith('.tsx') && components === 1 ? 'React' : file,
      block: await highlightCode(
        readFileSync(join(HERE, file), 'utf8'),
        languageOf(file),
        file
      ),
    });
  const names = new Set(tabs.map(tab => tab.name));
  if (names.size !== tabs.length)
    throw new Error(
      `two tabs of one example share a name: ${files.join(', ')}`
    );
  return tabs;
}

/** Code in tabs, the first open. */
export function CodeTabs({ tabs, label }: { tabs: CodeTab[]; label: string }) {
  return (
    <CodeBlockTabs defaultValue={tabs[0]?.name}>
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
  );
}

/**
 * A live example: the component running on the page, and under it the
 * code that makes it, read from the very file the page imports, so what is
 * shown is what runs. A document the component draws comes first, then
 * the same diagram as Mermaid, then the component.
 */
export async function Example({ name }: { name: string }) {
  const entry = EXAMPLES[name];
  if (!entry) throw new Error(`no example is named ${name}`);
  const Server = entry.component;
  const tabs = await tabsFor(entry.files, entry.doc);
  return (
    <section className='example' aria-label={entry.title}>
      <div className='example-head'>
        <b>{entry.title}</b>
        <span>runs {entry.runs}</span>
      </div>
      <div className='example-result'>
        {Server ? <Server /> : <LiveExample name={name} />}
      </div>
      <CodeTabs tabs={tabs} label={`The code of ${entry.title}`} />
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
    <section className='example' aria-label='An SVG string from a script'>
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
