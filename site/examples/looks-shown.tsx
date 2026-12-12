import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  CodeBlockTab,
  CodeBlockTabs,
  CodeBlockTabsList,
  CodeBlockTabsTrigger,
} from '~/components/code-block';
import { highlightCode } from '~/lib/highlight';
import { LOOKS } from './looks/src/looks';
import { LooksLive } from './looks-live';

const FOLDER = join(process.cwd(), 'examples', 'looks');

/** The files that make each look, beyond the ones every look shares. */
function filesOf(id: string): string[] {
  const own = [`src/looks/${id}.ts`, `src/looks/${id}.css`];
  return id === 'editorial' ? [...own, 'src/fonts/serif.ts'] : own;
}

/** The looks page's example, drawn when the page is built: the live App,
 *  with each look's own files highlighted once, so the page shows the
 *  code of whichever look is chosen right under it. */
export async function LooksShown() {
  const code: Record<string, React.ReactNode> = {};
  for (const look of LOOKS) {
    const tabs = [];
    for (const file of filesOf(look.id))
      tabs.push({
        name: file,
        block: await highlightCode(
          readFileSync(join(FOLDER, file), 'utf8'),
          file.endsWith('.css') ? 'css' : 'ts',
          file
        ),
      });
    code[look.id] = (
      <CodeBlockTabs defaultValue={tabs[0]?.name}>
        <CodeBlockTabsList label={`The code of the ${look.name} look`}>
          {tabs.map(tab => (
            <CodeBlockTabsTrigger key={tab.name} value={tab.name} tag='new'>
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
  return <LooksLive code={code} />;
}
