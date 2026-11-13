/* @drawsmith/react/server: drawing on a server. A Server Component that
   sends the finished diagram in the HTML, a function that prepares a
   drawing for classic server rendering, and a diagram as markup with no
   script. The diagram as an SVG string is `renderDiagram` from
   @drawsmith/core/render. */
export {
  type PrepareDiagramOptions,
  prepareDiagram,
  ServerDiagram,
  type ServerDiagramProps,
  StaticDiagram,
  type StaticDiagramProps,
} from './server/server';
