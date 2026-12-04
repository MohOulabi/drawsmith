import type { PngRequest } from '../worker/png-worker';

/** Where the worker gets its files: resvg's wasm file and the fonts, the
 *  bundled ones first, each at a URL your host serves. */
export interface PngFiles {
  wasm: string | URL;
  fonts: (string | URL)[];
}

async function bytes(address: string | URL): Promise<Uint8Array> {
  const response = await fetch(address);
  if (!response.ok) throw new Error(`${address} could not be fetched`);
  return new Uint8Array(await response.arrayBuffer());
}

// [!mark ask:22]
export async function pngInAWorker(
  source: string,
  files: PngFiles
): Promise<{ png: Uint8Array; width: number; height: number }> {
  const request: PngRequest = {
    source,
    wasm: await bytes(files.wasm),
    fonts: await Promise.all(files.fonts.map(bytes)), // [!note The order counts: the first font is drawn with first.]
  };
  const worker = new Worker(
    new URL('../worker/png-worker.ts', import.meta.url),
    {
      type: 'module',
    }
  );
  try {
    return await new Promise((resolve, reject) => {
      worker.onmessage = event =>
        event.data.error
          ? reject(new Error(event.data.error))
          : resolve(event.data);
      worker.onerror = event => reject(new Error(event.message));
      worker.postMessage(request);
    });
  } finally {
    worker.terminate();
  }
}
