import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fromDrawio } from '@drawsmith/core/drawio';
import { Canvas, EditorRoot } from '@drawsmith/react/edit';

// A draw.io file read when the page is built, every box where draw.io had
// it, and handed to the editor as a document. Its fill colours become the
// nearest colours of the palette.
export async function DrawioFile() {
  const text = readFileSync(
    join(process.cwd(), 'examples/order.drawio'),
    'utf8'
  );
  const read = await fromDrawio(text);
  if (read.status !== 'ok') return <p>The file could not be read.</p>;
  return (
    <EditorRoot defaultDoc={read.doc}>
      <Canvas style={{ height: 440 }} pressToPan />
    </EditorRoot>
  );
}
