// @vitest-environment node
import { createTheme } from '@drawsmith/core/theme';
import { renderToStaticMarkup, renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Diagram } from '../diagram/diagram';
import { drawDiagram } from '../diagram/draw';
import { inputFingerprint, themeKey } from '../diagram/input-key';
import { prepareDiagram, ServerDiagram, StaticDiagram } from './server';

const FLOW = 'flowchart LR\n  a[Start] -->|go| b{Ok?}\n  b --> c[Done]';

// No DOM here: everything must run as it would on a server.
describe('drawing on a server', () => {
  it('prepares a drawing of the input, with its fingerprint', async () => {
    const p = await prepareDiagram({ source: FLOW });
    expect(p.status).toBe('ok');
    expect(p.key).toBe(inputFingerprint(FLOW, undefined));
    // The same as the browser draws: one chain, deterministic numbers.
    const again = await drawDiagram({ source: FLOW }, { worker: false });
    if (p.status !== 'ok' || again?.status !== 'ok') return;
    expect(JSON.stringify(p.scene)).toBe(JSON.stringify(again.scene));
    expect(JSON.parse(JSON.stringify(p))).toEqual(p);
  });

  it('renders the finished diagram in the HTML, not a loading state', async () => {
    const prepared = await prepareDiagram({ source: FLOW });
    const html = renderToString(<Diagram source={FLOW} prepared={prepared} />);
    expect(html).toContain('data-drawsmith-status="ok"');
    expect(html).toContain('role="figure"');
    expect(html).toContain('>Start</text>');
    // Before any script, the picture is fitted by its viewBox alone.
    expect(html).toMatch(/viewBox="[\d. -]+"/);
    expect(html).toContain('aspect-ratio');
    // The description is in the HTML for screen readers.
    expect(html).toContain('Flowchart, left to right, with 3 steps');
  });

  it("keeps a node's link in markup with no script", async () => {
    const source = `${FLOW}\n  click a "https://example.com/a"`;
    const html = renderToStaticMarkup(await StaticDiagram({ source }));
    expect(html).toContain(
      'data-drawsmith-id="a" style="cursor:pointer"><a href="https://example.com/a"><g '
    );
  });

  it('tells drawings with leaves stacked from those without', async () => {
    const doc = {
      version: 1,
      kind: 'org',
      nodes: ['h', 'a', 'b', 'c'].map(id => ({ id, label: id })),
      edges: ['a', 'b', 'c'].map(id => ({ id: `e${id}`, from: 'h', to: id })),
    };
    const p = await prepareDiagram({ doc }, { stackLeavesOver: 2 });
    expect(p.key).toBe(inputFingerprint(undefined, doc, undefined, 2));
    expect(p.key).not.toBe(inputFingerprint(undefined, doc));
    // Shown at once by a viewer given the same number, not by another.
    const same = renderToString(
      <Diagram doc={doc} stackLeavesOver={2} prepared={p} />
    );
    expect(same).toContain('data-drawsmith-status="ok"');
    const other = renderToString(<Diagram doc={doc} prepared={p} />);
    expect(other).not.toContain('data-drawsmith-status="ok"');
  });

  it('ignores a drawing prepared from another input', async () => {
    const prepared = await prepareDiagram({ source: FLOW });
    const html = renderToString(
      <Diagram source={`${FLOW}\n  c --> a`} prepared={prepared} />
    );
    expect(html).toContain('data-drawsmith-status="loading"');
  });

  it('is a Server Component that sends the drawing to the client one', async () => {
    const element = await ServerDiagram({ source: FLOW, colors: 'system' });
    const html = renderToString(element);
    expect(html).toContain('data-drawsmith-status="ok"');
    // `system` colours come with the HTML, scoped to this diagram.
    expect(html).toMatch(/<div id="drawsmith-[a-z0-9]+"/);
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

  it('draws in a host theme and sends its colours with the drawing', async () => {
    const theme = createTheme({
      node: { fontSize: 30 },
      dark: { palette: { teal: '#00ffcc' } },
    });
    const p = await prepareDiagram({ source: FLOW }, { theme });
    expect(p.key).toBe(inputFingerprint(FLOW, undefined, theme));
    expect(p.key).not.toBe(inputFingerprint(FLOW, undefined));
    expect(p.themeCss?.scope).toBe(themeKey(theme));
    expect(p.themeCss?.css).toContain('--drawsmith-teal:#00ffcc;');
    if (p.status !== 'ok') throw new Error('not drawn');
    expect(JSON.stringify(p.scene)).toContain('"fontSize":30');
    // A browser given the same theme hydrates the drawing as it is; one
    // given none draws again.
    const html = renderToString(
      <Diagram source={FLOW} theme={theme} prepared={p} />
    );
    expect(html).toContain('data-drawsmith-status="ok"');
    expect(html).toContain(`data-drawsmith-theme="${themeKey(theme)}"`);
    expect(html).toContain('--drawsmith-teal:#00ffcc;');
    expect(renderToString(<Diagram source={FLOW} prepared={p} />)).toContain(
      'data-drawsmith-status="loading"'
    );
    const still = renderToStaticMarkup(
      await StaticDiagram({ source: FLOW, theme })
    );
    expect(still).toContain(`data-drawsmith-theme="${themeKey(theme)}"`);
    expect(still).toContain('font-size="30"');
  });

  it('draws marks into a static picture as plain values', async () => {
    const theme = createTheme({
      marks: { running: { color: 'indigo', strokeWidth: 2.5 } },
    });
    const plain = renderToStaticMarkup(
      await StaticDiagram({ source: FLOW, theme })
    );
    const still = renderToStaticMarkup(
      await StaticDiagram({ source: FLOW, theme, marks: { a: 'running' } })
    );
    expect(plain).not.toContain('stroke="var(--drawsmith-indigo)"');
    expect(still).toContain('stroke="var(--drawsmith-indigo)"');
    expect(still).toContain('stroke-width="2.5"');
    expect(still).not.toContain('data-drawsmith-mark="');
  });

  it('renders a quiet state for input it cannot draw', async () => {
    const html = renderToStaticMarkup(
      await StaticDiagram({ source: 'pie title Pets\n  "Dogs" : 3' })
    );
    expect(html).toContain('Pie charts can');
  });
});
