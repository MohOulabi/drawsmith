import { renderDiagram } from '@drawsmith/core/render';
import { renderPng } from '@drawsmith/export/wasm';

/** What the worker is sent: the diagram, and every file as bytes. */
export interface PngRequest {
  source: string;
  wasm: Uint8Array;
  fonts: Uint8Array[];
}

// [!mark worker:18]
self.addEventListener('message', async (event: MessageEvent<PngRequest>) => {
  const { source, wasm, fonts } = event.data;
  const drawn = await renderDiagram(source, { colors: 'light' }); // [!note Reads, lays out and draws the SVG in the worker, as on a server.]
  if (drawn.status !== 'ok') {
    self.postMessage({ error: `not drawn: ${drawn.status}` });
    return;
  }
  try {
    // [!mark wasm:5] [!note resvg compiled to WebAssembly. The worker reads no files: wasm and fonts arrive as bytes.]
    const { png, width, height } = await renderPng(drawn.svg, {
      scale: 2,
      wasm,
      fonts,
    });
    self.postMessage({ png, width, height }, { transfer: [png.buffer] });
  } catch (error) {
    self.postMessage({ error: String(error) }); // [!note It throws past the size limit, or with no fonts.]
  }
});
