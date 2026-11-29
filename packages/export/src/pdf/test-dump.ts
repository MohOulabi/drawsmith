/**
 * A PDF as text a person can read in a diff, for the golden tests: every
 * object as written, content streams unpacked, and font files and other
 * binary streams as their length and a hash. The first line holds a hash
 * of the whole file, so the bytes are held too. Nothing in the package's
 * entries imports this.
 */
import { createHash } from 'node:crypto';
import { unzlibSync } from 'fflate';

function hash(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex').slice(0, 16);
}

const decoder = new TextDecoder('latin1');

/** Whether bytes read as text: printable ASCII and line breaks. */
function readable(bytes: Uint8Array): boolean {
  for (const b of bytes)
    if (!(b === 10 || b === 13 || b === 9 || (b >= 0x20 && b < 0x7f)))
      return false;
  return true;
}

/** The objects of a PDF written by this package, in order: each
 *  object's text with its stream's bytes. */
export function pdfObjects(
  pdf: Uint8Array
): { n: number; dict: string; stream?: Uint8Array }[] {
  const text = decoder.decode(pdf);
  const out: { n: number; dict: string; stream?: Uint8Array }[] = [];
  const re = /(\d+) 0 obj\n/g;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    // the writer puts each dictionary on one line
    const start = re.lastIndex;
    const eol = text.indexOf('\n', start);
    const dict = text.slice(start, eol);
    if (text.startsWith('stream\n', eol + 1)) {
      const at = eol + 8;
      const length = Number(/\/Length (\d+)>>$/.exec(dict)?.[1]);
      let stream = pdf.slice(at, at + length);
      if (dict.includes('/FlateDecode')) stream = unzlibSync(stream);
      out.push({ n: Number(m[1]), dict, stream });
      re.lastIndex = at + length;
    } else {
      out.push({ n: Number(m[1]), dict });
      re.lastIndex = eol;
    }
  }
  return out;
}

/** The dump. */
export function dumpPdf(pdf: Uint8Array): string {
  let out = `% ${pdf.length} bytes, sha256 ${hash(pdf)}\n`;
  for (const o of pdfObjects(pdf)) {
    out += `${o.n}: ${o.dict}\n`;
    if (o.stream)
      out +=
        readable(o.stream) && !o.dict.includes('/Length1')
          ? `${decoder.decode(o.stream)}\n`
          : `<${o.stream.length} bytes, sha256 ${hash(o.stream)}>\n`;
  }
  return out;
}

/** Every content stream of a PDF, unpacked, joined. */
export function contentOf(pdf: Uint8Array): string {
  return pdfObjects(pdf)
    .filter(o => o.stream && readable(o.stream) && !o.dict.includes('/Length1'))
    .map(o => decoder.decode(o.stream))
    .join('\n');
}
