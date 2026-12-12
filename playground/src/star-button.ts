// A plugin written as a host writes one: a star button floating by the
// node selected, and the key S, each of which fills the selected nodes
// amber, or takes the fill off again, and a starred node is kept from
// being taken away. It is an extension, passed to the editor in
// `extensions` (edit.html does with `?star`), and uses only what an
// extension is given: the element, the store and the context.

import type { DiagramDoc } from '@drawsmith/core';
import type { Op } from '@drawsmith/core/edit';
import type { EditorExtension } from '@drawsmith/react/edit';

const starred = (doc: DiagramDoc) =>
  doc.nodes.filter(n => n.style?.fill === 'amber');

export const starButton: EditorExtension = (element, store, ctx) => {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'star-button';
  button.textContent = '★';
  button.setAttribute('aria-label', 'Star the selected node');
  button.hidden = true;
  document.body.append(button);

  /** Fills the selected nodes amber, or takes it off when all are. */
  function star(): void {
    const { doc, selection } = store.getState();
    const nodes = doc.nodes.filter(n => selection.includes(n.id));
    if (nodes.length === 0) return;
    const on = nodes.every(n => n.style?.fill === 'amber');
    const ops: Op[] = nodes.map(n =>
      on
        ? { op: 'update', id: n.id, unset: ['style.fill'] }
        : { op: 'update', id: n.id, set: { style: { fill: 'amber' } } }
    );
    store.apply(ops, { step: { label: on ? 'Unstarred' : 'Starred' } });
  }

  /** Keeps the button by the top right corner of the one node selected. */
  function place(): void {
    const { selection, doc } = store.getState();
    const id = selection.length === 1 ? selection[0] : undefined;
    const box = ctx.geometry()?.nodes.find(n => n.id === id);
    button.hidden = !box || !doc.nodes.some(n => n.id === id);
    if (!box) return;
    const at = ctx.toClient(box.x + box.w, box.y);
    button.style.left = `${at.x}px`;
    button.style.top = `${at.y}px`;
  }

  function onKey(e: KeyboardEvent): void {
    if (e.key !== 's' && e.key !== 'S') return;
    if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
    if (store.getState().selection.length === 0) return;
    // Taken before the editor's own keys, which leave a taken key alone,
    // so S stars the node and does not start typing into it.
    e.preventDefault();
    star();
  }

  button.addEventListener('click', star);
  element.addEventListener('keydown', onKey, { capture: true });
  const offSelection = store.onSelectionChange(place);
  // What is listened to through the context is let go when the plugin is
  // taken off; what is listened to on the store and the page is its own.
  ctx.onShown(place);
  ctx.onView(place);
  // A change that would take a starred node away (a key, a cut, a command
  // or an undo) is refused before it lands. It is asked beside the host's
  // own and goes with the plugin.
  ctx.addPolicy({
    canChange: ({ doc, after }) =>
      starred(doc).every(n => after.nodes.some(m => m.id === n.id)) || {
        allowed: false,
        reason: 'A starred node is kept.',
      },
  });
  return () => {
    offSelection();
    element.removeEventListener('keydown', onKey, { capture: true });
    button.remove();
  };
};
