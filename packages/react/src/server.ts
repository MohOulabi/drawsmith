/* @drawsmith/react/server: drawing on a server. A Server Component that
   sends the finished diagram in the HTML, a function that prepares a
   drawing for classic server rendering, a diagram as markup with no script,
   and the diagram as an SVG string. */
export {
  type PrepareOptions,
  prepareDiagram,
  type RenderedSvg,
  renderDiagramSvg,
  ServerDiagram,
  type ServerDiagramProps,
  StaticDiagram,
  type StaticDiagramProps,
} from './server/server';
