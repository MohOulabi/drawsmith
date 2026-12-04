import type { EditorExtension } from '@drawsmith/react/edit';

// [!mark extension:14] [!note Given the canvas's svg element, the store and a small context. It returns what takes it off again.]
export const addOnAltClick: EditorExtension = (element, _store, ctx) => {
  function clicked(event: MouseEvent) {
    if (!event.altKey) return;
    // [!note Only empty canvas: a click on a stage or a line keeps its own meaning.]
    if ((event.target as Element).closest('[data-drawsmith-kind]')) return;
    // [!mark place:6]
    const at = ctx.toCanvas(event.clientX, event.clientY);
    ctx.perform({
      type: 'command',
      name: 'addNode',
      args: { node: { label: 'New stage' }, at },
    }); // [!note Runs as a key would, so it is one undo step and obeys what people may do.]
  }
  element.addEventListener('click', clicked);
  return () => element.removeEventListener('click', clicked);
};
