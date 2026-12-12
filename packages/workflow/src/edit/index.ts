/* @drawsmith/workflow/edit: a delete that keeps the flow joined, as a
   command a host lists in `commands` and binds to its delete keys, or as
   the workflow kind's own form of the built-in delete. It asks the
   store's `canConnect` and reads the document as a graph, so it loads
   nothing of the step types or the runner. */

export {
  DELETE_AND_JOIN,
  deleteAndJoin,
  deleteAndJoinKindCommand,
} from './delete-and-join';
