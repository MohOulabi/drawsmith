/* What the server and wasm entries give is sent as it is: a `Response`
   takes the bytes with no copy, in its types and when it runs. */

import { describe, expect, it } from 'vitest';
import { renderDiagramPng } from '../node/index';

describe('a PNG made on a server', () => {
  it('goes into a Response with no copy', async () => {
    const result = await renderDiagramPng('flowchart LR\n  A --> B');
    if (result.status !== 'ok') throw new Error(result.status);
    const sent = new Response(result.png, {
      headers: { 'content-type': 'image/png' },
    });
    expect(new Uint8Array(await sent.arrayBuffer())).toEqual(result.png);
    expect(result.png.buffer).toBeInstanceOf(ArrayBuffer);
  });
});
