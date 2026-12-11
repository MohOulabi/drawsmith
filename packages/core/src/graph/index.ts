/*
 * `@drawsmith/core/graph`: a document read as a graph, for a program that
 * runs what a diagram draws. It reads and changes nothing, so it is apart
 * from the editing entry, and an entry of its own so a page that only
 * draws never loads it.
 */
export {
  type DocGraph,
  type GraphLink,
  type IgnoredEdge,
  type PortLinks,
  type ReadGraphOptions,
  readGraph,
} from './read-graph';
