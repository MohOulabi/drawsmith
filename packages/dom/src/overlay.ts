/* @drawsmith/dom/overlay: the overlay drawn into a page with no framework.
   `drawOverlays(editor, layer, looks)` keeps a group of SVG elements in
   step with an editing session, in the library's look or a host's, and is
   an entry of its own so an editor drawn by a framework never loads it.
   The looks it draws with are `@drawsmith/dom/looks`. */

export {
  drawOverlays,
  type HostLook,
  type OverlayLooks,
  type OverlaySource,
} from './overlay/draw';
