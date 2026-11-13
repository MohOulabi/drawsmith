/* The part of ELK's JSON graph format layout writes and reads. Declared
   here rather than imported from elkjs, so the published types of this
   module do not depend on elkjs's own declarations, and any ELK build (the
   host's own instance, a worker) fits. */

/** ELK layout options: option id to value, all strings.
 *  @internal */
export interface ElkOptions {
  [key: string]: string;
}

/** A point in an ELK result.
 *  @internal */
export interface ElkPoint {
  x: number;
  y: number;
}

/** A label, on an edge.
 *  @internal */
export interface ElkLabel {
  id: string;
  text?: string;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  layoutOptions?: ElkOptions;
}

/** A port: where an edge attaches to a node's side.
 *  @internal */
export interface ElkPort {
  id: string;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  layoutOptions?: ElkOptions;
}

/** One straight-segment run of an edge's route.
 *  @internal */
export interface ElkSection {
  id?: string;
  startPoint: ElkPoint;
  endPoint: ElkPoint;
  bendPoints?: ElkPoint[];
}

/** An edge, with its route once laid out.
 *  @internal */
export interface ElkEdge {
  id: string;
  sources: string[];
  targets: string[];
  labels?: ElkLabel[];
  sections?: ElkSection[];
  layoutOptions?: ElkOptions;
}

/** A node, a group (a node with children), or the root of the graph.
 *  @internal */
export interface ElkGraph {
  id: string;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  children?: ElkGraph[];
  ports?: ElkPort[];
  edges?: ElkEdge[];
  labels?: ElkLabel[];
  layoutOptions?: ElkOptions;
}

/** Anything that lays out an ELK graph: an elkjs `ELK` instance, or a
 *  host's own wrapper around one.
 *  @internal */
export interface ElkInstance {
  layout(graph: ElkGraph): Promise<ElkGraph>;
}
