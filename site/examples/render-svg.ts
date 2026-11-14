import { renderDiagram } from '@drawsmith/core/render';

const source = `flowchart LR
  push[Push to main] --> test{Tests pass?}
  test -->|Yes| ship[Deploy]
  test -->|No| fix[Fix and push again]
  fix --> test`;

// Mermaid text in, an SVG string out: on a server, in a build step or in
// a script, with no browser.
export async function drawRelease(): Promise<string> {
  const result = await renderDiagram(source, {
    colors: 'page', // [!code highlight]
    title: 'Releasing',
  });
  if (result.status !== 'ok') throw new Error(`not drawn: ${result.status}`);
  return result.svg;
}
