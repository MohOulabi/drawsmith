/* The page's own small glyphs, drawn on a 16 unit grid with one stroke
   weight, so they sit with the hairlines of the rest of the page. */

const PATHS = {
  search: 'M7 2.5a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9ZM10.3 10.3 13.5 13.5',
  plus: 'M8 3v10M3 8h10',
  minus: 'M3 8h10',
  fit: 'M2.5 6V2.5H6M10 2.5h3.5V6M13.5 10v3.5H10M6 13.5H2.5V10',
  actual: 'M4 4.5v7M4 4.5 2.8 5.6M10 4.5v7M10 4.5 8.8 5.6M6.8 7v.01M6.8 10v.01',
  close: 'M4 4l8 8M12 4l-8 8',
  sun: 'M8 5a3 3 0 1 0 0 6 3 3 0 0 0 0-6ZM8 1.5v1.5M8 13v1.5M1.5 8H3M13 8h1.5M3.4 3.4l1 1M11.6 11.6l1 1M3.4 12.6l1-1M11.6 4.4l1-1',
  moon: 'M13 9.8A5.5 5.5 0 0 1 6.2 3a5.5 5.5 0 1 0 6.8 6.8Z',
  download: 'M8 2.5v8M4.8 7.5 8 10.7l3.2-3.2M3 13.5h10',
  arrowIn: 'M13 8H3M6.5 4.5 3 8l3.5 3.5',
  arrowOut: 'M3 8h10M9.5 4.5 13 8l-3.5 3.5',
} as const;

export type GlyphName = keyof typeof PATHS;

export function Glyph({ name }: { name: GlyphName }) {
  return (
    <svg
      className='glyph'
      width='16'
      height='16'
      viewBox='0 0 16 16'
      aria-hidden='true'
      focusable='false'
    >
      <path d={PATHS[name]} />
    </svg>
  );
}

/** The mark beside the name: a survey crosshair in a square. */
export function Wordmark() {
  return (
    <span className='wordmark'>
      <svg width='18' height='18' viewBox='0 0 18 18' aria-hidden='true'>
        <rect x='1.5' y='1.5' width='15' height='15' rx='1.5' />
        <circle cx='9' cy='9' r='3.2' />
        <path d='M9 1.5v4M9 12.5v4M1.5 9h4M12.5 9h4' />
      </svg>
      <span>Atlas</span>
    </span>
  );
}
