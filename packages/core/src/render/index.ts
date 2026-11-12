/* @drawsmith/core/render: a source to an SVG string in one call, for build
   steps, command-line tools and servers. It holds Mermaid, layout, the
   scene and the renderer together, so a page that only reads or only draws
   in a browser never imports it. The font tables are loaded from
   @drawsmith/core/text/faces/default and ELK from elkjs, both on their own
   entries. */

export {
  type PreparedDiagram,
  type PreparedResult,
  prepareRender,
  type RenderDiagramOptions,
  type RenderEmpty,
  type RenderInput,
  type RenderInvalid,
  type RenderOk,
  type RenderResult,
  type RenderUnsupported,
  type RenderWarning,
  renderDiagram,
  type WriteOptions,
  writePrepared,
} from './render';
