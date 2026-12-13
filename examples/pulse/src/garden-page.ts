import { createDiagramStore } from '@drawsmith/core/edit';
import { garden } from './garden';
import { actions, draw, element, stage } from './page';

stage(
  'Branch by branch',
  'Pick a label to rename it. The branches follow the relationships in the Mermaid mind map.',
  `
<form id="rename"><input id="label" aria-label="Selected label" required maxlength="10" size="10"><button>Rename</button></form>
<button id="palette">Rotate colours</button>`
);
const store = createDiagramStore({ doc: garden().doc });
const label = element<HTMLInputElement>('label');
let selected = 'root';
let palette = 0;

function select(id: string) {
  selected = id;
  label.value = store.getState().doc.nodes.find(n => n.id === id)?.label ?? '';
  label.focus();
  label.select();
}

async function paint() {
  const { doc } = store.getState();
  await draw(doc, {
    background: true,
    transformScene: garden(palette).transformScene,
  });
  actions(
    new Map(doc.nodes.map(node => [node.id, `Rename ${node.label}`])),
    select
  );
}
element('rename').onsubmit = event => {
  event.preventDefault();
  if (!label.value.trim()) return;
  store.apply([
    { op: 'update', id: selected, set: { label: label.value.trim() } },
  ]);
  void paint();
};
element('palette').onclick = () => {
  palette++;
  void paint();
};
label.value = 'Launch';
void paint();
