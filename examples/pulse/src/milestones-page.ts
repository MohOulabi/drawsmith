import { MILESTONES, STAGES, TIMELINE, timelineLook } from './milestones';
import { actions, draw, element, stage } from './page';

const TASKS = [
  'Agree on the audience and the goal.',
  'Sketch the first version and build a prototype.',
  'Try the prototype with the team and record feedback.',
  'Publish the release and share the notes.',
];
stage(
  'Four weeks to launch',
  '',
  `<button id="previous">Previous</button><button id="next">Next week</button>`
);
let week = 0;
async function show(index: number) {
  week = (index + STAGES.length) % STAGES.length;
  element('help').textContent = `${STAGES[week]} · ${TASKS[week]}`;
  await draw(TIMELINE, {
    kinds: [MILESTONES],
    transformScene: timelineLook(week),
  });
  const labels = new Map(
    TIMELINE.nodes.map(node => [node.id, node.label ?? ''])
  );
  actions(
    labels,
    id => void show(TIMELINE.nodes.findIndex(node => node.id === id)),
    id => id === TIMELINE.nodes[week].id
  );
}
element('previous').onclick = () => void show(week - 1);
element('next').onclick = () => void show(week + 1);
void show(0);
