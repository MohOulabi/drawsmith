/**
 * For tests only: the fixtures, and draw.io's compressed form made from a
 * page's XML, as draw.io writes it (the XML URI-encoded, deflated with no
 * header, then base64).
 */
import { here, readText } from '../schema/test-files';

/** A fixture's text by its file name. */
export function fixture(name: string): string {
  return readText(here(`../drawio/fixtures/${name}`));
}

/** The fixtures that are draw.io files, by name. */
export const DRAWIO_FIXTURES: readonly string[] = [
  'flowchart.drawio',
  'containers.drawio',
  'connections.drawio',
  'html-labels.drawio',
  'pages-layers.drawio',
  'shapes.drawio',
  'rotated.drawio',
  'looks.drawio',
  'page-links.drawio',
  'label-links.drawio',
];

interface Compressor {
  writable: {
    getWriter(): {
      write(chunk: Uint8Array): Promise<void>;
      close(): Promise<void>;
    };
  };
  readable: {
    getReader(): {
      read(): Promise<{ done: boolean; value?: Uint8Array }>;
    };
  };
}

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function toBase64(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i] as number;
    const b = bytes[i + 1];
    const c = bytes[i + 2];
    const n = (a << 16) | ((b ?? 0) << 8) | (c ?? 0);
    out += B64[(n >> 18) & 63];
    out += B64[(n >> 12) & 63];
    out += b === undefined ? '=' : B64[(n >> 6) & 63];
    out += c === undefined ? '=' : B64[n & 63];
  }
  return out;
}

/** Raw deflate of some bytes, with the platform's CompressionStream. */
export async function deflateRaw(bytes: Uint8Array): Promise<Uint8Array> {
  const Stream = (
    globalThis as unknown as {
      CompressionStream: new (format: 'deflate-raw') => Compressor;
    }
  ).CompressionStream;
  const stream = new Stream('deflate-raw');
  const writer = stream.writable.getWriter();
  const writing = writer.write(bytes).then(() => writer.close());
  const reader = stream.readable.getReader();
  const chunks: Uint8Array[] = [];
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) chunks.push(value);
  }
  await writing;
  const out = new Uint8Array(chunks.reduce((n, c) => n + c.length, 0));
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.length;
  }
  return out;
}

/** Text as ASCII bytes (URI-encoded text is ASCII). */
function ascii(text: string): Uint8Array {
  const out = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) out[i] = text.charCodeAt(i) & 0xff;
  return out;
}

/** A page's XML compressed as draw.io compresses it. */
export async function compressPage(xml: string): Promise<string> {
  return toBase64(await deflateRaw(ascii(encodeURIComponent(xml))));
}

/**
 * A draw.io file with every page compressed: each `<diagram>` keeps its
 * attributes and holds its `mxGraphModel` as compressed text.
 */
export async function compressFile(file: string): Promise<string> {
  const pages = [
    ...file.matchAll(
      /(<diagram\b[^>]*>)\s*(<mxGraphModel[\s\S]*?<\/mxGraphModel>)\s*<\/diagram>/g
    ),
  ];
  let out = file;
  for (const [whole, open, model] of pages)
    out = out.replace(
      whole,
      `${open}${await compressPage(model as string)}</diagram>`
    );
  return out;
}
