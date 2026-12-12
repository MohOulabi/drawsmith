import type { ExampleEntry } from './index';
import TypeC4 from './type-c4/src/App';
import TypeC4Edit from './type-c4-edit/src/App';
import TypeJourney from './type-journey/src/App';
import TypeJourneyEdit from './type-journey-edit/src/App';
import TypeKanban from './type-kanban/src/App';
import TypeKanbanEdit from './type-kanban-edit/src/App';
import TypeMindMap from './type-mind-map/src/App';
import TypeMindMapEdit from './type-mind-map-edit/src/App';
import TypeRequirement from './type-requirement/src/App';
import TypeRequirementEdit from './type-requirement-edit/src/App';
import TypeSequence from './type-sequence/src/App';
import TypeSequenceEdit from './type-sequence-edit/src/App';
import TypeTimeline from './type-timeline/src/App';
import TypeTimelineEdit from './type-timeline-edit/src/App';

/** The examples of the guides on layout and the diagram types, by the name
 *  each page gives `<Example>`. Each part of the docs keeps its entries in
 *  a file of its own, which `index.ts` spreads in, so work on one part
 *  edits no shared file. */
export const LAYOUT_GUIDE_EXAMPLES: Record<string, ExampleEntry> = {
  'type-mind-map': {
    title: 'A launch plan as a mind map',
    host: 'vite',
    component: TypeMindMap,
    folder: true,
    files: [{ path: 'src/App.tsx', tag: 'changed' }],
    runs: 'in the browser',
    try: 'Hold Ctrl and scroll to zoom in on a branch. Each branch from the centre has its own colour.',
  },
  'type-sequence': {
    title: 'A checkout as a sequence diagram',
    host: 'vite',
    component: TypeSequence,
    folder: true,
    files: [{ path: 'src/App.tsx', tag: 'changed' }],
    runs: 'in the browser',
    try: 'Follow the messages from the top down. The alt box holds the two answers the card can get.',
  },
  'type-requirement': {
    title: 'The needs of a password reset',
    host: 'vite',
    component: TypeRequirement,
    folder: true,
    files: [{ path: 'src/App.tsx', tag: 'changed' }],
    runs: 'in the browser',
    try: 'Read the rows of reset, then follow the three dashed lines into it.',
  },
  'type-timeline': {
    title: 'A year of releases as a timeline',
    host: 'vite',
    component: TypeTimeline,
    folder: true,
    files: [{ path: 'src/App.tsx', tag: 'changed' }],
    runs: 'in the browser',
    try: 'Each section has its own colour, and each month holds what shipped in it.',
  },
  'type-journey': {
    title: 'Signing up, as a user journey',
    host: 'vite',
    component: TypeJourney,
    folder: true,
    files: [{ path: 'src/App.tsx', tag: 'changed' }],
    runs: 'in the browser',
    try: 'Look for the rose card. That is the worst moment of signing up.',
  },
  'type-kanban': {
    title: 'A sprint as a kanban board',
    host: 'vite',
    component: TypeKanban,
    folder: true,
    files: [{ path: 'src/App.tsx', tag: 'changed' }],
    runs: 'in the browser',
    try: 'Each card is coloured by its priority. Fix the label overlap shows its ticket and owner.',
  },
  'type-c4': {
    title: 'A shop’s containers in C4',
    host: 'vite',
    component: TypeC4,
    folder: true,
    files: [{ path: 'src/App.tsx', tag: 'changed' }],
    runs: 'in the browser',
    try: 'The frame is the shop. Card processor stands outside it, in grey.',
  },
  'type-mind-map-edit': {
    title: 'The launch plan, editable',
    host: 'vite',
    component: TypeMindMapEdit,
    folder: true,
    files: [
      { path: 'src/App.tsx', tag: 'changed' },
      { path: 'src/launch-plan-editor.tsx', tag: 'new' },
    ],
    runs: 'in the browser',
    try: 'Click Product, then Add a subtopic. Click Marketing and fold it. Undo takes back each step.',
  },
  'type-sequence-edit': {
    title: 'The checkout, editable',
    host: 'vite',
    component: TypeSequenceEdit,
    folder: true,
    files: [
      { path: 'src/App.tsx', tag: 'changed' },
      { path: 'src/checkout-editor.tsx', tag: 'new' },
    ],
    runs: 'in the browser',
    try: 'Choose Payments and Web app, then Add a message. It goes after the last one. Undo and Redo take it back and forth.',
  },
  'type-requirement-edit': {
    title: 'The password reset, editable',
    host: 'vite',
    component: TypeRequirementEdit,
    folder: true,
    files: [
      { path: 'src/App.tsx', tag: 'changed' },
      { path: 'src/password-reset-editor.tsx', tag: 'new' },
    ],
    runs: 'in the browser',
    try: 'Click a box, then Copy the selected box. Delete it again, or press Undo. Drag a box, or double click it to change its words.',
  },
  'type-timeline-edit': {
    title: 'The releases, editable',
    host: 'vite',
    component: TypeTimelineEdit,
    folder: true,
    files: [
      { path: 'src/App.tsx', tag: 'changed' },
      { path: 'src/releases-editor.tsx', tag: 'new' },
    ],
    runs: 'in the browser',
    try: 'Click Public beta, then Add an event. Click the band October, then Add a period, or Move the period earlier. Drag an event onto an event of another month. Click a point on an event to add the next one. Undo takes back each step, and the text under the canvas follows.',
  },
  'type-journey-edit': {
    title: 'Signing up, editable',
    host: 'vite',
    component: TypeJourneyEdit,
    folder: true,
    files: [
      { path: 'src/App.tsx', tag: 'changed' },
      { path: 'src/sign-up-editor.tsx', tag: 'new' },
    ],
    runs: 'in the browser',
    try: 'Click the band Sign up, then Add a task or Add a stage. Drag a task onto a task of another stage. Click a point on a task to add the next one. Undo takes back each step, and the text under the canvas follows.',
  },
  'type-kanban-edit': {
    title: 'The sprint board, editable',
    host: 'vite',
    component: TypeKanbanEdit,
    folder: true,
    files: [
      { path: 'src/App.tsx', tag: 'changed' },
      { path: 'src/sprint-editor.tsx', tag: 'new' },
    ],
    runs: 'in the browser',
    try: 'Choose Done, then Add a card. Undo takes it back. You can also drag a card to another column.',
  },
  'type-c4-edit': {
    title: 'The shop, editable',
    host: 'vite',
    component: TypeC4Edit,
    folder: true,
    files: [
      { path: 'src/App.tsx', tag: 'changed' },
      { path: 'src/shop-editor.tsx', tag: 'new' },
    ],
    runs: 'in the browser',
    try: 'Click Orders API, then Add the same kind beside it. Undo and Redo take it back and forth.',
  },
  'choose-layout': {
    title: 'The order flow editor with layout buttons',
    live: true,
    folder: true,
    files: [
      { path: 'app/edit/layout-buttons.tsx', tag: 'new' },
      { path: 'app/edit/order-editor.tsx', tag: 'add' },
      'app/order-flow.json',
    ],
    runs: 'in the browser',
    try: 'Press Down: the flow is laid out top to bottom in one step. Drag Card payment away, then press Auto layout and it goes back in line. Drag it away again, press Lock, then Auto layout: it stays where you put it.',
  },
  'custom-layout': {
    title: 'Steps laid out by a grid of your own',
    live: true,
    folder: true,
    files: [
      { path: 'lib/grid-layout.ts', tag: 'new' },
      { path: 'app/steps/steps.tsx', tag: 'new' },
      { path: 'app/steps/page.tsx', tag: 'new' },
    ],
    runs: 'in the browser',
    try: 'Press Add a step: the steps drawn stay in their cells and the new one takes the next. Remove the second step, and its cell stays empty until Start again.',
  },
  'layout-dagre': {
    title: 'Services laid out by dagre',
    live: true,
    folder: true,
    files: [
      { path: 'lib/dagre-layout.ts', tag: 'new' },
      { path: 'lib/hold-still.ts', tag: 'new' },
      { path: 'app/services/services.tsx', tag: 'new' },
      { path: 'app/services/page.tsx', tag: 'new' },
    ],
    runs: 'in the browser',
    try: 'Press Add a service: dagre lays everything out again and the drawing stays where it was. Press Editor, drag a service away, then press Auto layout to have dagre put it back.',
  },
  'layout-d3-hierarchy': {
    title: 'A team laid out by d3-hierarchy',
    live: true,
    folder: true,
    files: [
      { path: 'lib/tidy-tree-layout.ts', tag: 'new' },
      { path: 'lib/hold-still.ts', tag: 'new' },
      { path: 'app/team/team.tsx', tag: 'new' },
      { path: 'app/team/page.tsx', tag: 'new' },
    ],
    runs: 'in the browser',
    try: 'Press A line across: the document is no longer a tree, the router draws that line and the layout says so below. Press Editor, select a person and press Delete, and the tree closes up.',
  },
  'layout-elk': {
    title: 'A network laid out by your own ELK',
    live: true,
    folder: true,
    files: [
      { path: 'lib/elk-layout.ts', tag: 'new' },
      { path: 'lib/hold-still.ts', tag: 'new' },
      { path: 'app/network/network.tsx', tag: 'new' },
      { path: 'app/network/page.tsx', tag: 'new' },
    ],
    runs: 'in the browser',
    try: 'Press radial and mrtree to lay the same network out with another ELK algorithm. Press Editor, drag a machine, then press Auto layout.',
  },
  'layout-d3-force': {
    title: 'People laid out by d3-force',
    live: true,
    folder: true,
    files: [
      { path: 'lib/force-layout.ts', tag: 'new' },
      { path: 'app/people/people.tsx', tag: 'new' },
      { path: 'app/people/page.tsx', tag: 'new' },
    ],
    runs: 'in the browser',
    try: 'Press Add a person a few times: the people drawn before move a little and the new one finds room. Press Start again, and the first five settle afresh.',
  },
  edges: {
    title: 'The editor with controls for a line',
    host: 'vite',
    live: true,
    folder: true,
    files: [
      'src/App.tsx',
      { path: 'src/line-controls.tsx', tag: 'new' },
      { path: 'src/order-editor.tsx', tag: 'changed' },
      'src/order-flow.json',
    ],
    runs: 'in the browser',
    try: 'Click the line labelled now. Choose curved, then the end dot, then right for where it leaves. Then click the line from Send an invoice to Order placed, drag the middle of its upright stretch to bend it, and press Clear bends.',
  },
  rotate: {
    title: 'The editor with buttons that turn a stage',
    host: 'vite',
    live: true,
    folder: true,
    files: [
      'src/App.tsx',
      { path: 'src/turn-buttons.tsx', tag: 'new' },
      { path: 'src/order-editor.tsx', tag: 'changed' },
      'src/order-flow.json',
    ],
    runs: 'in the browser',
    try: 'Click Card payment, then Turn right. Its lines follow. Then drag the round handle off its top right corner, and hold Shift to turn in steps of 15 degrees.',
  },
  'several-diagrams': {
    title: 'A mind map and a sequence diagram beside the order flow',
    host: 'vite',
    live: true,
    folder: true,
    files: [
      'src/App.tsx',
      { path: 'src/region-buttons.tsx', tag: 'new' },
      { path: 'src/order-editor.tsx', tag: 'changed' },
      'src/order-flow.json',
    ],
    runs: 'in the browser',
    try: 'Press Add a mind map, Add a sequence diagram, then Show all. Drag a region by the chip above its corner. Select a topic and press Tab to add one. The order flow stays where it is.',
  },
  trees: {
    title: 'An org chart to edit',
    host: 'vite',
    live: true,
    folder: true,
    files: [
      { path: 'src/App.tsx', tag: 'changed' },
      { path: 'src/org-chart.tsx', tag: 'new' },
      { path: 'src/team.json', tag: 'new' },
    ],
    runs: 'in the browser',
    try: 'Click Omar Nasser and press Add a report. Click Yusuf Karim and press Fold or open to show Finance. Then press Lay out again. People with no reports stand in a column once a manager has more than two.',
  },
};
