import { LINES, METRO, mapLook, network } from './metro';
import { actions, draw, element, stage } from './page';

stage(
  'Across the city',
  'Pick a line to trace its stops. Select an interchange to cycle through its lines.',
  `
<label>Line <select id="line"><option value="-1">All lines</option>${LINES.map((name, index) => `<option value="${index}">${name}</option>`).join('')}</select></label>
<button id="all">Show all</button>`
);

const doc = network();
const select = element<HTMLSelectElement>('line');
function visit(id: string) {
  const lines = [
    ...new Set(
      doc.edges
        .filter(e => e.from === id || e.to === id)
        .map(e => String(e.meta?.line))
    ),
  ];
  select.value = lines[(lines.indexOf(select.value) + 1) % lines.length];
  void paint();
}
async function paint() {
  await draw(doc, {
    background: true,
    kinds: [METRO],
    transformScene: mapLook(Number(select.value)),
  });
  actions(
    new Map(
      doc.nodes
        .filter(n => n.label)
        .map(n => [n.id, `Show a line through ${n.label}`])
    ),
    visit
  );
}
select.onchange = () => void paint();
element('all').onclick = () => {
  select.value = '-1';
  void paint();
};
void paint();
