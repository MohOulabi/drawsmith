/*
 * The file itself: numbered objects, streams compressed with zlib
 * (fflate, the same bytes in every engine), the cross-reference table and
 * the trailer. Objects are numbered in the order they are asked for, so
 * the same drawing gives the same file.
 */
import { zlibSync } from 'fflate';
import { hex, latin1 } from './format';

/** A reference to object `n`, as written in a dictionary. */
export function ref(n: number): string {
  return `${n} 0 R`;
}

/** Streams shorter than this are written as they are: compressing them
 *  saves nothing. */
const SMALLEST_COMPRESSED = 64;

/** Writes the objects of one PDF file. */
export class PdfWriter {
  private readonly bodies: (Uint8Array | undefined)[] = [];

  /** A new object number, for an object written later. */
  alloc(): number {
    this.bodies.push(undefined);
    return this.bodies.length;
  }

  /** Writes object `n`: a dictionary, array or other value as text. */
  put(n: number, value: string): void {
    this.bodies[n - 1] = latin1(`${n} 0 obj\n${value}\nendobj\n`);
  }

  /** Writes object `n` as a stream with the dictionary entries `dict`
   *  (without the brackets and the length), compressed when that helps
   *  and `compress` is not false. */
  stream(n: number, dict: string, data: Uint8Array, compress = true): void {
    let body = data;
    let filter = '';
    if (compress && data.length >= SMALLEST_COMPRESSED) {
      body = zlibSync(data, { level: 6 });
      filter = '/Filter /FlateDecode ';
    }
    const head = latin1(
      `${n} 0 obj\n<<${dict ? `${dict} ` : ''}${filter}/Length ${body.length}>>\nstream\n`
    );
    const tail = latin1('\nendstream\nendobj\n');
    const out = new Uint8Array(head.length + body.length + tail.length);
    out.set(head, 0);
    out.set(body, head.length);
    out.set(tail, head.length + body.length);
    this.bodies[n - 1] = out;
  }

  /**
   * The whole file, with `root` as the catalog and `info` as the
   * document's information dictionary. `id` makes the two halves of the
   * file's `/ID`, from the bytes written; it is given them all.
   */
  async finish(
    root: number,
    info: number,
    id: (body: Uint8Array) => Promise<Uint8Array>
  ): Promise<Uint8Array<ArrayBuffer>> {
    const head = latin1('%PDF-1.7\n%\xe2\xe3\xcf\xd3\n');
    const parts: Uint8Array[] = [head];
    const offsets: number[] = [];
    let at = head.length;
    this.bodies.forEach((body, i) => {
      if (!body) throw new Error(`pdf: object ${i + 1} was never written`);
      offsets.push(at);
      parts.push(body);
      at += body.length;
    });
    let xref = `xref\n0 ${this.bodies.length + 1}\n0000000000 65535 f \n`;
    for (const o of offsets)
      xref += `${String(o).padStart(10, '0')} 00000 n \n`;
    const body = join(parts);
    const digest = hex(await id(body));
    const trailer =
      `trailer\n<</Size ${this.bodies.length + 1} /Root ${ref(root)} /Info ${ref(info)} /ID [${digest} ${digest}]>>\n` +
      `startxref\n${at}\n%%EOF\n`;
    return join([body, latin1(xref + trailer)]);
  }
}

function join(parts: readonly Uint8Array[]): Uint8Array<ArrayBuffer> {
  let length = 0;
  for (const p of parts) length += p.length;
  const out = new Uint8Array(length);
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}
