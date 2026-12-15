// Fit the SVG title using the same typeface as the card. A character count
// alone clips wide glyphs and wastes space on narrow ones.
const context = globalThis.document?.createElement('canvas').getContext('2d');
const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

export const SUBJECT_PITCH = 23;

export function subjectLines(
  subject: string,
  width: number,
  size: number,
  limit: number
) {
  if (context) context.font = `555 ${size}px "Geist Variable", sans-serif`;
  const fits = (text: string) =>
    (context?.measureText(text).width ?? text.length * size * 0.55) <= width;
  const lines: string[] = [];
  // Only measure the beginning of very large messages. The context menu
  // and accessible name always carry the complete, unmodified subject.
  let rest = subject.slice(0, 512);
  for (let row = 1; row <= limit; row++) {
    if (fits(rest)) {
      lines.push(rest);
      break;
    }
    const last = row === limit;
    let end = 0;
    let space = 0;
    for (const { index, segment } of graphemes.segment(rest)) {
      if (segment === ' ') space = index;
      const next = index + segment.length;
      if (end && !fits(rest.slice(0, next) + (last ? '…' : ''))) break;
      end = next;
    }
    const cut = last ? end : space || end;
    lines.push(rest.slice(0, cut).trimEnd() + (last ? '…' : ''));
    rest = rest.slice(cut).trimStart();
  }
  return lines;
}
