/* @drawsmith/core/render: a source to an SVG string in one call, for build
   steps, command-line tools and servers. It holds Mermaid, layout, the
   scene and the renderer together, so a page that only reads or only draws
   in a browser never imports it. The font tables are loaded from
   @drawsmith/core/text/faces/default and ELK from elkjs, both on their own
   entries. */

export {
  type PreparedRender,
  type PrepareRenderResult,
  prepareRender,
  type RenderDiagramOptions,
  type RenderEmpty,
  type RenderError,
  type RenderInput,
  type RenderOk,
  type RenderResult,
  type RenderUnsupported,
  type RenderWarning,
  renderDiagram,
  type WritePreparedOptions,
  writePrepared,
} from './render';
