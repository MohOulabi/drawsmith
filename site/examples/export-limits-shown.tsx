import type { DiagramDoc } from '@drawsmith/core';
import type { DiagramFile } from '@drawsmith/core/file';
import {
  pdfAtItsOwnSize,
  pdfWithLinksChecked,
} from './limits-pdf/lib/pdf-files';
import { pngThatFits } from './limits-png/lib/png-files';
import { svgForOtherTools } from './limits-svg/lib/svg-files';
import {
  drawioWithStandIns,
  mermaidWithTheDocument,
} from './limits-text/lib/text-files';

/*
 * What the ways round on the export limits page give, each run by the
 * example's own functions when the site is built, so the page shows what
 * the code does today.
 */

/** A line of what a run gave, in words. */
function Said({ lines }: { lines: string[] }) {
  return (
    <ul className='m-0 flex list-disc flex-col gap-1 pl-5 text-sm'>
      {lines.map(line => (
        <li key={line}>{line}</li>
      ))}
    </ul>
  );
}

/** The flat SVG, drawn as an image, and what a strict renderer would
 *  still draw wrongly in it. */
export async function LimitsSvgShown() {
  const { svg, problems } = await svgForOtherTools();
  return (
    <figure className='m-0 flex flex-col gap-2'>
      <img
        src={`data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`}
        alt='The order flow from the flat SVG: Order, Pack and Ship in a row.'
        style={{ width: '100%', height: 'auto', backgroundColor: '#fff' }}
      />
      <figcaption>
        <Said
          lines={[
            `svgForOtherTools gave ${Math.round(svg.length / 100) / 10} KB of SVG with no stylesheet.`,
            problems.length
              ? `checkFlatSvg found: ${problems.join(', ')}.`
              : 'checkFlatSvg found nothing a strict renderer would draw wrongly.',
          ]}
        />
      </figcaption>
    </figure>
  );
}

/** Twelve boxes, too many pixels at the scale asked for under a small
 *  limit. */
const GRID = `flowchart LR
${Array.from({ length: 4 }, (_, row) => `  a${row}[Area ${row + 1}] --> b${row}[Check] --> c${row}[Done]`).join('\n')}`;

/** A PNG asked for at 40 times its size under a limit of one million
 *  pixels, and the scale it was drawn at. */
export async function LimitsPngShown() {
  const made = await pngThatFits(GRID, 40, 1_000_000);
  if (made.status !== 'ok')
    throw new Error(`the PNG could not be drawn: ${made.status}`);
  return (
    <figure className='m-0 flex flex-col gap-2'>
      <img
        src={`data:image/png;base64,${Buffer.from(made.png).toString('base64')}`}
        alt='Four rows of three boxes: an area, a check and done.'
        style={{ width: '100%', height: 'auto', backgroundColor: '#fff' }}
      />
      <figcaption>
        <Said
          lines={[
            `Asked for at scale 40, drawn at ${made.width} by ${made.height} pixels, ${(made.width * made.height).toLocaleString('en-US')} in all, under the limit of 1,000,000.`,
          ]}
        />
      </figcaption>
    </figure>
  );
}

/** Two pages, the first linking to one the file does not have. */
const PAGES: DiagramFile = {
  version: 1,
  pages: [
    {
      id: 'overview',
      name: 'Overview',
      doc: {
        version: 1,
        nodes: [{ id: 'pay', label: 'Pay', link: '#page=payments' }],
        edges: [],
      },
    },
    {
      id: 'payment',
      name: 'Payment',
      doc: { version: 1, nodes: [{ id: 'card', label: 'Card' }], edges: [] },
    },
  ],
};

/** A wide diagram's own page size, and the link check's message. */
export async function LimitsPdfShown() {
  const wide = await pdfAtItsOwnSize(
    `flowchart LR\n${Array.from({ length: 12 }, (_, i) => `  s${i}[Step ${i + 1}] --> s${i + 1}`).join('\n')}`
  );
  if (wide.status !== 'ok')
    throw new Error(`the PDF could not be drawn: ${wide.status}`);
  let checked = 'pdfWithLinksChecked found no broken link.';
  try {
    await pdfWithLinksChecked(PAGES);
  } catch (error) {
    checked = `pdfWithLinksChecked stopped: ${error instanceof Error ? error.message.replace(/\n/g, ' ') : String(error)}`;
  }
  return (
    <Said
      lines={[
        `pdfAtItsOwnSize gave a page of ${Math.round(wide.width)} by ${Math.round(wide.height)} points for a flow of thirteen steps, ${(wide.pdf.length / 1000).toFixed(1)} KB.`,
        checked,
      ]}
    />
  );
}

/** A small flow with a shape of its own, a place and a shadow. */
const GATE_FLOW: DiagramDoc = {
  version: 1,
  nodes: [
    { id: 'order', label: 'Order', x: 0, y: 0, style: { shadow: 'soft' } },
    { id: 'gate', label: 'In stock?', shape: 'custom:gate', x: 220, y: 0 },
  ],
  edges: [{ id: 'check', from: 'order', to: 'gate' }],
};

/** The Mermaid text with what it leaves out, and the draw.io file's. */
export async function LimitsTextShown() {
  const mermaid = mermaidWithTheDocument(GATE_FLOW);
  const drawio = await drawioWithStandIns(GATE_FLOW);
  return (
    <div className='flex flex-col gap-2'>
      <pre className='m-0 overflow-x-auto text-sm'>
        <code>{mermaid.mermaid}</code>
      </pre>
      <Said
        lines={[
          `Mermaid left out, by code: ${mermaid.leftOut.join(', ')}. The JSON beside it is ${mermaid.json.length} characters and holds everything.`,
          `draw.io left out, by code: ${drawio.leftOut.join(', ')}. The file is ${(drawio.drawio.length / 1000).toFixed(1)} KB.`,
        ]}
      />
    </div>
  );
}
