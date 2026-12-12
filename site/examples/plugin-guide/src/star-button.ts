import type { DiagramDoc } from '@drawsmith/core';
import type { Op } from '@drawsmith/core/edit';
import type { EditorExtension } from '@drawsmith/react/edit';

const starred = (doc: DiagramDoc) =>
  doc.nodes.filter(n => n.style?.fill === 'amber');

// [!mark shape:1] [!note The element, the store and the context are all an extension is given.]
export const starButton: EditorExtension = (element, store, ctx) => {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'star-button';
  button.textContent = '★';
  button.setAttribute('aria-label', 'Star the selected stage');
  button.style.position = 'fixed'; // [!note Placed by the page's own pixels, which toClient gives.]
  button.hidden = true;
  document.body.append(button);

  /** Fills the selected stages amber, or takes it off when all are. */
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

  // [!mark place:10] [!note Keeps the button by the top right corner of the one stage selected.]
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

  // [!mark key:7]
  function onKey(e: KeyboardEvent): void {
    if (e.key !== 's' && e.key !== 'S') return;
    if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
    if (store.getState().selection.length === 0) return;
    // [!note The editor's own keys leave a key you took alone, so S stars the stage and does not start typing into it.]
    e.preventDefault();
    star();
  }

  button.addEventListener('click', star);
  element.addEventListener('keydown', onKey, { capture: true }); // [!note Capture, so it hears S before the editor does.]
  const offSelection = store.onSelectionChange(place);
  // [!mark listen:2] [!note Let go of when the extension is taken off, whether or not it lets go itself.]
  ctx.onShown(place);
  ctx.onView(place);
  // [!mark refuse:7] [!note Asked beside your own canChange, and taken away with the extension.]
  ctx.addPolicy({
    canChange: ({ doc, after }) =>
      starred(doc).every(n => after.nodes.some(m => m.id === n.id)) || {
        allowed: false,
        reason: 'A starred stage is kept.',
      },
  });
  // [!mark off:5] [!note What it listened to on the store and the page is its own to let go of.]
  return () => {
    offSelection();
    element.removeEventListener('keydown', onKey, { capture: true });
    button.remove();
  };
};
