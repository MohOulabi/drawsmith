// A picture made by an export held against the same part of the live view,
// pixel by pixel, in the page: the tolerance the editor's export check
// states, since a browser sets edges a shade differently into a canvas than
// on screen. Every pixel the export draws off its own ground is compared,
// outside the boxes given (labels, a host's cards), with the export laid
// where it fits best within a few pixels.

/** On average the drawn pixels are within MEAN of the screenshot a
 *  channel, and at most SHARE percent differ by more than CHANNEL, which a
 *  shape or a line out of place or in another colour would. */
export const PICTURE_MEAN = 6;
export const PICTURE_CHANNEL = 128;
export const PICTURE_SHARE = 0.5;

type Evaluate = <T>(source: string) => Promise<T>;

/** What a comparison found. */
export interface Compared {
  /** Pixels the export draws, outside the boxes left out. */
  drawn: number;
  /** Of them, those off by more than `PICTURE_CHANNEL`. */
  differ: number;
  /** The mean of the largest channel difference over drawn pixels. */
  mean: number;
  /** `differ` as a percentage of `drawn`. */
  share: number;
  /** Where the export was laid, in pixels from the corner given. */
  at: string;
  /** Whether it is within the tolerance. */
  ok: boolean;
}

function base64(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString('base64');
}

/** Reads a PNG's bytes into the page as `window[name]`, its pixels. */
export async function pngIntoPage(
  evaluate: Evaluate,
  name: string,
  png: Uint8Array
): Promise<{ w: number; h: number }> {
  return evaluate(`(async () => {
    const bytes = Uint8Array.from(atob(${JSON.stringify(base64(png))}), c => c.charCodeAt(0));
    const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
    const c = new OffscreenCanvas(bitmap.width, bitmap.height);
    const g = c.getContext('2d');
    g.drawImage(bitmap, 0, 0);
    window[${JSON.stringify(name)}] = g.getImageData(0, 0, bitmap.width, bitmap.height);
    return { w: bitmap.width, h: bitmap.height };
  })()`);
}

/**
 * Draws an SVG the page holds (the value of `svgExpression`, a string) into
 * the page as `window[name]`, the part `crop` of its view box (in its own
 * units, from the view box's corner) at `scale` pixels a unit.
 */
export async function svgIntoPage(
  evaluate: Evaluate,
  name: string,
  svgExpression: string,
  crop: { x: number; y: number; w: number; h: number },
  scale: number
): Promise<{ w: number; h: number }> {
  return evaluate(`(async () => {
    const svg = await (${svgExpression});
    const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
    const img = new Image();
    img.src = url;
    await img.decode();
    const w = Math.round(${crop.w * scale}), h = Math.round(${crop.h * scale});
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const g = c.getContext('2d');
    const k = img.naturalWidth / Number(svg.match(/viewBox="[^ ]+ [^ ]+ ([^ ]+)/)[1]);
    g.drawImage(img, ${crop.x} * k, ${crop.y} * k, ${crop.w} * k, ${crop.h} * k, 0, 0, w, h);
    URL.revokeObjectURL(url);
    window[${JSON.stringify(name)}] = g.getImageData(0, 0, w, h);
    return { w, h };
  })()`);
}

/**
 * Compares the export's pixels (`window[exported]`) with the screenshot's
 * (`window[shot]`), leaving out every pixel of the export on its own ground
 * (the colour of its corner) and inside `boxes` (in the screenshot's
 * pixels, as [left, top, right, bottom]). The export is laid at every even
 * offset up to `room` pixels and the best fit is kept.
 */
export async function comparePictures(
  evaluate: Evaluate,
  exported: string,
  shot: string,
  boxes: number[][],
  room: number
): Promise<Compared> {
  const r = await evaluate<Omit<Compared, 'share' | 'ok'>>(`(() => {
    const png = window[${JSON.stringify(exported)}];
    const shot = window[${JSON.stringify(shot)}];
    const ground = png.data.subarray(0, 3);
    const boxes = ${JSON.stringify(boxes)};
    const out = (x, y) => boxes.some(b => x >= b[0] && x <= b[2] && y >= b[1] && y <= b[3]);
    const count = (ox, oy) => {
      let differ = 0, drawn = 0, sum = 0;
      for (let y = 0; y < png.height; y++)
        for (let x = 0; x < png.width; x++) {
          const i = (y * png.width + x) * 4;
          let off = 0;
          for (let k = 0; k < 3; k++) off = Math.max(off, Math.abs(png.data[i + k] - ground[k]));
          if (off <= 2 || out(x + ox, y + oy)) continue;
          drawn++;
          const j = ((y + oy) * shot.width + x + ox) * 4;
          let most = 0;
          for (let k = 0; k < 3; k++) most = Math.max(most, Math.abs(png.data[i + k] - shot.data[j + k]));
          sum += most;
          if (most > ${PICTURE_CHANNEL}) differ++;
        }
      return { differ, drawn, mean: sum / Math.max(1, drawn) };
    };
    let best = { differ: Infinity, drawn: 0, mean: 0, ox: 0, oy: 0 };
    for (let oy = 0; oy <= ${2 * room}; oy += 2)
      for (let ox = 0; ox <= ${2 * room}; ox += 2) {
        if (ox + png.width > shot.width || oy + png.height > shot.height) continue;
        const r = count(ox, oy);
        if (r.mean + r.differ < best.mean + best.differ) best = { ...r, ox, oy };
      }
    return { differ: best.differ, drawn: best.drawn, mean: best.mean, at: best.ox + ', ' + best.oy };
  })()`);
  const share = (100 * r.differ) / Math.max(1, r.drawn);
  return {
    ...r,
    share,
    ok: r.drawn > 0 && r.mean <= PICTURE_MEAN && share <= PICTURE_SHARE,
  };
}

/** A comparison as a line of a check's detail. */
export function describeCompared(c: Compared): string {
  return `mean ${c.mean.toFixed(2)}/255; ${c.differ} of ${c.drawn} pixels off (${c.share.toFixed(3)}%), laid at ${c.at}`;
}

/** The pixels the page holds as `window[name]`, as PNG bytes, to keep. */
export async function pageImagePng(
  evaluate: Evaluate,
  name: string
): Promise<Uint8Array> {
  const data = await evaluate<string>(`(async () => {
    const image = window[${JSON.stringify(name)}];
    const c = new OffscreenCanvas(image.width, image.height);
    c.getContext('2d').putImageData(image, 0, 0);
    const b = new Uint8Array(await (await c.convertToBlob({ type: 'image/png' })).arrayBuffer());
    let s = '';
    for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
    return btoa(s);
  })()`);
  return Buffer.from(data, 'base64');
}
