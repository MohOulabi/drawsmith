/* @drawsmith/react/internal/content: a host's own React content inside
   nodes and on edge labels. Diagram loads it on demand when it is given
   `renderNode` or `renderEdgeLabel`, so a page that never draws content
   never loads it; the editing canvas reaches it by the package's name. It
   is not for hosts: the types a host needs are in the main entry. */
export {
  type ContentInner,
  type ContentInput,
  ContentLayer,
  type ContentMemory,
  type ContentOutput,
  type ContentPart,
  type ContentState,
  type ContentUnder,
  type HostContent,
  type PlacedContent,
  placeContent,
  type RenderEdgeLabel,
  type RenderEndLabel,
  type RenderFrameTitle,
  type RenderNode,
  resolveContent,
  stripItem,
} from './diagram/content';
