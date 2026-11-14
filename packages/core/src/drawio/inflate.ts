/**
 * draw.io's compressed page: the page's XML, URI-encoded, deflated with no
 * header, then base64. It is undone with what the platform gives:
 * `DecompressionStream`, in browsers, Node and Bun alike. The core package
 * compiles without DOM types, so the few calls made are typed here.
 */

/** The most characters a page may inflate to; more is refused, so a small
 *  file cannot fill the memory. */
export const MAX_INFLATED = 32 * 1024 * 1024;

interface Writer {
  write(chunk: Uint8Array): Promise<void>;
  close(): Promise<void>;
}
interface Reader {
  read(): Promise<{ done: boolean; value?: Uint8Array }>;
  cancel(): Promise<void>;
}
interface Decompressor {
  writable: { getWriter(): Writer };
  readable: { getReader(): Reader };
}
type DecompressorClass = new (format: 'deflate-raw') => Decompressor;
type DecoderClass = new (
  label: 'utf-8'
) => { decode(bytes: Uint8Array): string };

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

/** Base64 text to bytes, ignoring white space; null when it holds anything
 *  else. */
export function fromBase64(text: string): Uint8Array | null {
  const clean = text.replace(/\s+/g, '').replace(/=+$/, '');
  if (!/^[A-Za-z0-9+/]*$/.test(clean) || clean.length % 4 === 1) return null;
  const out = new Uint8Array(Math.floor((clean.length * 3) / 4));
  let bits = 0;
  let value = 0;
  let o = 0;
  for (let i = 0; i < clean.length; i++) {
    value = (value << 6) | B64.indexOf(clean.charAt(i));
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out[o++] = (value >> bits) & 0xff;
    }
  }
  return out.subarray(0, o);
}

/** Bytes to text: UTF-8 where the platform decodes it, else one character
 *  per byte (draw.io's compressed text is URI-encoded, so plain ASCII). */
function bytesToText(bytes: Uint8Array): string {
  const Decoder = (globalThis as { TextDecoder?: DecoderClass }).TextDecoder;
  if (Decoder) return new Decoder('utf-8').decode(bytes);
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += 0x2000)
    parts.push(String.fromCharCode(...bytes.subarray(i, i + 0x2000)));
  return parts.join('');
}

/** What inflating a page gave: its XML text, or why there is none. */
export type Inflated = { ok: true; text: string } | { ok: false; why: string };

/**
 * Inflates a compressed page to its XML text. Never rejects.
 */
export async function inflatePage(content: string): Promise<Inflated> {
  const bytes = fromBase64(content);
  if (!bytes) return { ok: false, why: 'it is not base64' };
  const Stream = (globalThis as { DecompressionStream?: DecompressorClass })
    .DecompressionStream;
  if (!Stream)
    return { ok: false, why: 'this platform has no DecompressionStream' };
  let inflated: Uint8Array;
  try {
    const stream = new Stream('deflate-raw');
    const writer = stream.writable.getWriter();
    const writing = writer.write(bytes).then(() => writer.close());
    writing.catch(() => undefined);
    const reader = stream.readable.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      size += value.length;
      if (size > MAX_INFLATED) {
        reader.cancel().catch(() => undefined);
        return { ok: false, why: 'it inflates to more than 32 MiB' };
      }
      chunks.push(value);
    }
    await writing;
    inflated = new Uint8Array(size);
    let at = 0;
    for (const chunk of chunks) {
      inflated.set(chunk, at);
      at += chunk.length;
    }
  } catch {
    return { ok: false, why: 'its compressed data is damaged' };
  }
  let text = bytesToText(inflated);
  if (!text.trimStart().startsWith('<')) {
    try {
      text = decodeURIComponent(text);
    } catch {
      return { ok: false, why: 'its text is not URI-encoded' };
    }
  }
  return { ok: true, text };
}
