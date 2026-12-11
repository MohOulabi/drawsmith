/* @drawsmith/dom: what shows a diagram in a page with no framework. The
   viewport (pan, zoom and fit on an element) and the mark store (a host's
   words on drawn elements, for live state).

   createViewport, fitView, lowestZoom and readableZoom are here for the bindings and
   for the editing entry, which reaches them through the package's name so
   a page that views and edits holds one copy; they are not for hosts.
   Each is tagged @internal, which leaves it out of the declaration
   files. */
export {
  createMarks,
  isMark,
  isMarkStore,
  type MarkOptions,
  type MarkStore,
  type Marks,
} from './marks';
export {
  createViewport,
  fitView,
  lowestZoom,
  readableZoom,
  type Viewport,
  type ViewportController,
  type ViewportMode,
} from './viewport';
