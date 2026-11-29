/* @drawsmith/workflow/edit: a delete that keeps the flow joined, a command a
   host lists in `commands` and binds to its delete keys. It asks the
   store's `canConnect` and reads the document as a graph, so it loads
   nothing of the step kinds or the runner. */

export { DELETE_AND_JOIN, deleteAndJoin } from './delete-and-join';
