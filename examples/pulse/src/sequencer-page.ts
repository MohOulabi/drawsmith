import { createDiagramStore } from '@drawsmith/core/edit';
import { play } from './audio';
import { actions, draw, element, stage } from './page';
import { LANES, machine, SEQUENCER, sequence } from './sequencer';

stage(
  'Play a beat',
  'Switch pads on and off, then press Play. Each column is a sixteenth note.',
  `
<button id="play">Play</button>
<label>Tempo <input type="range" min="72" max="180" value="144" id="tempo"></label>
<button id="clear">Clear</button><button id="reset">Reset</button>`
);
const initial = sequence();
const store = createDiagramStore({ doc: initial, kinds: [SEQUENCER] });
const tempo = element<HTMLInputElement>('tempo');
const button = element('play');
const current = () => store.getState().doc;
const bpm = () => Number(tempo.value);
let stop: (() => void) | undefined;
let playing = -1;

function highlight(step: number) {
  const host = element('drawing');
  for (const node of host.querySelectorAll('.playing'))
    node.classList.remove('playing');
  playing = step;
  if (step >= 0)
    for (let lane = 0; lane < LANES.length; lane++) {
      host
        .querySelector(`[data-drawsmith-id="pad-${lane}-${step}"]`)
        ?.classList.add('playing');
    }
}

async function paint() {
  const doc = current();
  await draw(doc, { kinds: [SEQUENCER], transformScene: machine(bpm()) });
  const pads = doc.nodes.filter(n => n.meta);
  const labels = new Map(
    pads.map(n => [
      n.id,
      `${LANES[Number(n.meta?.lane)]}, step ${Number(n.meta?.step) + 1}`,
    ])
  );
  const lit = new Set(pads.filter(n => n.meta?.lit).map(n => n.id));
  actions(
    labels,
    id => {
      const node = pads.find(n => n.id === id);
      if (!node) return;
      store.apply([
        {
          op: 'update',
          id,
          set: { meta: { ...node.meta, lit: !lit.has(id) } },
        },
      ]);
      void paint();
    },
    id => lit.has(id)
  );
  highlight(playing);
}

function pattern(clear: boolean) {
  store.apply(
    initial.nodes
      .filter(n => n.meta)
      .map(n => ({
        op: 'update',
        id: n.id,
        set: { meta: { ...n.meta, lit: clear ? false : n.meta?.lit } },
      }))
  );
  void paint();
}
function pause() {
  stop?.();
  stop = undefined;
  button.textContent = 'Play';
}
button.onclick = () => {
  if (stop) return pause();
  stop = play(current, bpm, highlight);
  button.textContent = 'Stop';
};
element('clear').onclick = () => pattern(true);
element('reset').onclick = () => pattern(false);
tempo.oninput = () => void paint();
document.addEventListener('visibilitychange', () => {
  if (document.hidden) pause();
});
window.addEventListener('pagehide', pause);
void paint();
