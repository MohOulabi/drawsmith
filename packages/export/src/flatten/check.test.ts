import { describe, expect, it } from 'vitest';
import { checkFlatSvg } from './check';
import { flattenSvg } from './flatten';

const NS = 'xmlns="http://www.w3.org/2000/svg"';

describe('checkFlatSvg', () => {
  it('passes a plain SVG', () => {
    expect(
      checkFlatSvg(
        `<svg ${NS} font-family="'Inter Arabic'"><path d="M0,0" fill="rgba(0,0,0,0.5)"/><text font-weight="600">a</text></svg>`
      )
    ).toEqual([]);
  });

  it('names everything a strict renderer would draw wrongly', () => {
    const problems = checkFlatSvg(
      `<svg ${NS} class="drawsmith-diagram" style="--drawsmith-background:#fff;direction:rtl">` +
        '<style>.a{fill:red}</style>' +
        '<marker id="m" orient="auto-start-reverse"><path d="M0,0" fill="context-stroke"/></marker>' +
        '<path d="M0,0" fill="var(--drawsmith-background)" stroke="color-mix(in oklab, red, blue)"/>' +
        '<path d="M0,0" fill="oklch(0.5 0.1 200)"/>' +
        '<foreignObject width="1" height="1"/>' +
        '<text font-family="system-ui" font-weight="550">a</text>' +
        '<text font-style="italic" font-weight="800">b</text>' +
        '</svg>'
    );
    expect(problems).toEqual([
      '<svg>: class="drawsmith-diagram"',
      '<svg>: custom property --drawsmith-background',
      '<svg>: direction rtl',
      '<style>: element left in',
      '<marker>: orient auto-start-reverse',
      '<path>: fill context-stroke',
      '<path>: fill uses var()',
      '<path>: stroke uses colour syntax color-mix(in oklab, red, blue)',
      '<path>: fill uses colour syntax oklch(0.5 0.1 200)',
      '<foreignObject>: element left in',
      '<text>: font family system-ui has no face',
      '<text>: font weight 550 has no face',
      '<text>: font weight 800 italic has no face',
    ]);
  });

  /* Nothing renderSvg writes uses markers, a foreignObject or lines as
     tspans, so the flattener leaves them as they are and the check says
     so, rather than letting them through. */
  it('still flags what the flattener does not rewrite', () => {
    const flat = flattenSvg(
      `<svg ${NS}><defs><marker id="m" orient="auto-start-reverse"><path d="M0,0" fill="context-stroke"/></marker></defs>` +
        '<switch><foreignObject width="1" height="1"/><text>fallback</text></switch></svg>'
    );
    expect(checkFlatSvg(flat)).toEqual([
      '<marker>: orient auto-start-reverse',
      '<path>: fill context-stroke',
      '<foreignObject>: element left in',
    ]);
  });
});
