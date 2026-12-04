import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderDiagram } from '@drawsmith/core/render';

/** What the example's Markdown page holds once built: its fence drawn as
 *  the plugin draws it, light or dark with the computer. */
export async function MarkdownInNextShown() {
  const page = readFileSync(
    join(process.cwd(), 'examples/markdown-in-next/app/guide/page.mdx'),
    'utf8'
  );
  const fence = /```mermaid title="([^"]*)"\n([\s\S]*?)```/.exec(page);
  const result = await renderDiagram(fence?.[2] ?? '', {
    colors: 'system',
    title: fence?.[1] ?? '',
  });
  return (
    <div>
      <p className='example-subhead'>How an order ships</p>
      {result.status === 'ok' ? (
        <figure
          className='drawsmith'
          // biome-ignore lint/security/noDangerouslySetInnerHtml: the SVG drawn from the example's own Markdown in this repository
          dangerouslySetInnerHTML={{
            // The plugin lets the picture shrink to its column, never grow.
            __html: result.svg.replace(
              ' style="',
              ' style="max-width:100%;height:auto;'
            ),
          }}
        />
      ) : null}
    </div>
  );
}
