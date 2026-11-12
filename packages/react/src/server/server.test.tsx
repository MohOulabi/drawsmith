// @vitest-environment node
import { renderToStaticMarkup, renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Diagram } from '../diagram/diagram';
import { drawDiagram } from '../diagram/draw';
import { inputFingerprint } from '../diagram/input-key';
import {
  prepareDiagram,
  renderDiagramSvg,
  ServerDiagram,
  StaticDiagram,
} from './server';

const FLOW = 'flowchart LR\n  a[Start] -->|go| b{Ok?}\n  b --> c[Done]';

// No DOM here: everything must run as it would on a server.
describe('drawing on a server', () => {
  it('prepares a drawing of the input, with its fingerprint', async () => {
    const p = await prepareDiagram({ source: FLOW });
    expect(p.status).toBe('ready');
    expect(p.key).toBe(inputFingerprint(FLOW, undefined));
    // The same as the browser draws: one chain, deterministic numbers.
    const again = await drawDiagram({ source: FLOW }, { worker: false });
    if (p.status !== 'ready' || again?.status !== 'ready') return;
    expect(JSON.stringify(p.scene)).toBe(JSON.stringify(again.scene));
    expect(JSON.parse(JSON.stringify(p))).toEqual(p);
  });

  it('renders the finished diagram in the HTML, not a loading state', async () => {
    const prepared = await prepareDiagram({ source: FLOW });
    const html = renderToString(<Diagram source={FLOW} prepared={prepared} />);
    expect(html).toContain('data-status="ready"');
    expect(html).toContain('role="figure"');
    expect(html).toContain('>Start</text>');
    // Before any script, the picture is fitted by its viewBox alone.
    expect(html).toMatch(/viewBox="[\d. -]+"/);
    expect(html).toContain('aspect-ratio');
    // The description is in the HTML for screen readers.
    expect(html).toContain('Flowchart, left to right, with 3 steps');
  });

  it('ignores a drawing prepared from another input', async () => {
    const prepared = await prepareDiagram({ source: FLOW });
    const html = renderToString(
      <Diagram source={`${FLOW}\n  c --> a`} prepared={prepared} />
    );
    expect(html).toContain('data-status="loading"');
  });

  it('is a Server Component that sends the drawing to the client one', async () => {
    const element = await ServerDiagram({ source: FLOW, theme: 'auto' });
    const html = renderToString(element);
    expect(html).toContain('data-status="ready"');
    // `auto` colours come with the HTML, scoped to this diagram.
    expect(html).toMatch(/<div id="ds-[a-z0-9]+"/);
    expect(html).toContain('@media (prefers-color-scheme:dark)');
  });

  it('renders a static diagram with no script and its description', async () => {
    const html = renderToStaticMarkup(
      await StaticDiagram({ source: FLOW, title: 'How it goes' })
    );
    expect(html).toContain('role="img"');
    expect(html).toContain('aria-label="How it goes"');
    expect(html).toContain('Start leads to Ok?');
    expect(html).not.toContain('tabindex');
    expect(html).not.toContain('<script');
  });

  it('renders a quiet state for input it cannot draw', async () => {
    const html = renderToStaticMarkup(
      await StaticDiagram({ source: 'pie title Pets\n  "Dogs" : 3' })
    );
    expect(html).toContain('Pie charts can');
  });

  it('writes a standalone SVG string', async () => {
    const { result, svg } = await renderDiagramSvg({ source: FLOW });
    expect(result.status).toBe('ready');
    expect(svg?.startsWith('<svg xmlns="http://www.w3.org/2000/svg"')).toBe(
      true
    );
    const none = await renderDiagramSvg({ source: '' });
    expect(none.svg).toBeNull();
  });
});
