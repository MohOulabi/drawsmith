// A standalone page for trying the viewport by hand and for the browser
// check. `?mode=full-page` fills the window; the default embeds a diagram in
// the middle of a long page, so the page's own scrolling can be tested
// around it. Build and open it with `bun run demo:viewport`.

import {
  createViewport,
  type Viewport,
  type ViewportMode,
} from '../../src/editor/viewport/index.ts';

const NS = 'http://www.w3.org/2000/svg';
const COLUMNS = 6;
const ROWS = 4;
const NODE_W = 140;
const NODE_H = 60;
const GAP_X = 60;
const GAP_Y = 80;

const params = new URLSearchParams(location.search);
const mode: ViewportMode =
  params.get('mode') === 'full-page' ? 'full-page' : 'embedded';

const style = document.createElement('style');
style.textContent = `
  body { margin: 0; font: 14px system-ui, sans-serif; color: #1f2933; }
  .filler { height: 1200px; padding: 16px;
    background: repeating-linear-gradient(#f4f6f8 0 40px, #e8ecf0 40px 80px); }
  svg.diagram { display: block; background: #fff; outline: none; }
  svg.diagram:focus-visible { box-shadow: inset 0 0 0 2px #3b82f6; }
  .embedded svg.diagram { width: min(640px, 100% - 32px); height: 400px;
    margin: 24px auto; border: 1px solid #c9d1d9; border-radius: 8px; }
  .full-page svg.diagram { position: fixed; inset: 0; width: 100%;
    height: 100%; }
  .status { position: fixed; right: 8px; bottom: 8px; padding: 4px 8px;
    background: #1f2933; color: #fff; border-radius: 4px;
    font: 12px ui-monospace, monospace; }
  .node rect { fill: #eef4ff; stroke: #3b82f6; }
  .node.clicked rect { fill: #fde68a; }
  .node text { font-size: 14px; text-anchor: middle; dominant-baseline: middle;
    user-select: none; }
`;
document.head.append(style);
document.body.className = mode;

const svg = document.createElementNS(NS, 'svg');
svg.setAttribute('class', 'diagram');
svg.setAttribute('aria-label', 'Demo diagram');
const stage = document.createElementNS(NS, 'g');
svg.append(stage);

const clicks: string[] = [];
for (let r = 0; r < ROWS; r++) {
  for (let c = 0; c < COLUMNS; c++) {
    const id = `n${r}-${c}`;
    const g = document.createElementNS(NS, 'g');
    g.setAttribute('class', 'node');
    g.setAttribute('data-drawsmith-id', id);
    g.setAttribute(
      'transform',
      `translate(${c * (NODE_W + GAP_X)} ${r * (NODE_H + GAP_Y)})`
    );
    const rect = document.createElementNS(NS, 'rect');
    rect.setAttribute('width', String(NODE_W));
    rect.setAttribute('height', String(NODE_H));
    rect.setAttribute('rx', '8');
    const text = document.createElementNS(NS, 'text');
    text.setAttribute('x', String(NODE_W / 2));
    text.setAttribute('y', String(NODE_H / 2));
    text.textContent = id;
    g.append(rect, text);
    g.addEventListener('click', () => {
      clicks.push(id);
      g.classList.toggle('clicked');
    });
    stage.append(g);
  }
}

const bounds = {
  x: 0,
  y: 0,
  w: COLUMNS * NODE_W + (COLUMNS - 1) * GAP_X,
  h: ROWS * NODE_H + (ROWS - 1) * GAP_Y,
};

const status = document.createElement('div');
status.className = 'status';

if (mode === 'embedded') {
  const above = document.createElement('div');
  above.className = 'filler';
  above.textContent =
    'Scroll down to the diagram. Scrolling over it moves the page while ' +
    'the diagram fits; pinch or ctrl+wheel to zoom it, then scroll inside.';
  const below = document.createElement('div');
  below.className = 'filler';
  document.body.append(above, svg, below, status);
} else {
  document.body.append(svg, status);
}

const viewport = createViewport(svg, { mode, bounds });

function draw(v: Viewport): void {
  stage.setAttribute('transform', `translate(${v.x} ${v.y}) scale(${v.zoom})`);
  status.textContent =
    `${mode}  zoom ${(v.zoom * 100).toFixed(0)} %  ` +
    `touch-action ${svg.style.touchAction}`;
}
viewport.subscribe(draw);
draw(viewport.get());

// What the browser check reads.
Object.assign(window, { viewport, clicks, bounds });
