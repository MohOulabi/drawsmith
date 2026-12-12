import { renderDiagram } from '@drawsmith/core/render';
import { checkFlatSvg, flattenSvg } from '@drawsmith/export';

const ORDER_FLOW = `flowchart LR
  order[Order] --> pack[Pack]
  pack --> ship([Ship])`;

// An SVG to save or send: its colours are written in the file.
// [!mark travels:6]
export async function svgToSend(source: string = ORDER_FLOW): Promise<string> {
  // [!note system holds the light and the dark colours, and follows the reader's setting.]
  const result = await renderDiagram(source, { colors: 'system' });
  if (result.status !== 'ok')
    throw new Error(`the diagram could not be drawn: ${result.status}`);
  return result.svg;
}

// An SVG for a design tool or a strict renderer: no stylesheet, no
// classes, no variables, every colour written out.
// [!mark strict:7]
export async function svgForOtherTools(
  source: string = ORDER_FLOW
): Promise<{ svg: string; problems: string[] }> {
  const svg = flattenSvg(await svgToSend(source), { colors: 'light' });
  // [!note What a strict renderer would still draw wrongly, one line each. Empty here.]
  const problems = checkFlatSvg(svg);
  return { svg, problems };
}
