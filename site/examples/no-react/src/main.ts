import '@drawsmith/core/theme.css';
import '@drawsmith/core/fonts.css';
import { startEditor } from './editor';
import orderFlow from './order-flow.json';

const svg = document.querySelector('#editor') as SVGSVGElement;
const undo = document.querySelector('#undo') as HTMLButtonElement;
const redo = document.querySelector('#redo') as HTMLButtonElement;

// [!mark start:1]
const editor = startEditor(svg, orderFlow);

// [!mark buttons:9] [!note The store holds the diagram and its history. Your buttons call it straight.]
undo.addEventListener('click', () => editor.store.undo());
redo.addEventListener('click', () => editor.store.redo());
function update() {
  const { canUndo, canRedo } = editor.store.getState();
  undo.disabled = !canUndo;
  redo.disabled = !canRedo;
}
editor.store.subscribe(update);
update();
