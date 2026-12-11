// @vitest-environment node
import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Diagram } from './diagram';

// No DOM here: rendering on a server must not touch window or document.
describe('Diagram on a server', () => {
  it('renders its loading state', () => {
    const html = renderToString(
      <Diagram source={'flowchart LR\n  a --> b'} colors='system' />
    );
    expect(html).toContain('data-drawsmith-status="loading"');
    expect(html).toContain('data-drawsmith-mode="system"');
    expect(html).not.toContain('<svg');
  });

  it('renders the host loading view and a fixed theme', () => {
    const html = renderToString(
      <Diagram doc={{}} colors='dark' renderLoading={() => 'Wait'} />
    );
    expect(html).toContain('data-drawsmith-mode="dark"');
    expect(html).toContain('Wait');
  });
});
