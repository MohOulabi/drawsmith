// Bundles the viewport demo into one HTML file in a temporary folder and
// returns its path. Run directly, it prints the path to open in a browser.

import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export async function buildDemo(): Promise<string> {
  const result = await Bun.build({
    entrypoints: [join(import.meta.dir, 'demo.ts')],
    target: 'browser',
    minify: false,
  });
  const [output] = result.outputs;
  if (!result.success || !output) {
    throw new Error(`demo build failed:\n${result.logs.join('\n')}`);
  }
  const js = (await output.text()).replaceAll('</script', '<\\/script');
  const html =
    '<!doctype html><html lang="en"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width, initial-scale=1">' +
    '<title>Viewport demo</title></head><body>' +
    `<script type="module">${js}</script></body></html>`;
  const dir = mkdtempSync(join(tmpdir(), 'drawsmith-viewport-'));
  const file = join(dir, 'demo.html');
  writeFileSync(file, html);
  return file;
}

if (import.meta.main) {
  const file = await buildDemo();
  console.log(`Embedded:  file://${file}`);
  console.log(`Full page: file://${file}?mode=full-page`);
}
