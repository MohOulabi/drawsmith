// An editor with no framework: the session on one <svg>, the picture drawn
// with renderSvg and everything over it with drawOverlays. With
// `?points=arrow` the page draws each connection point as an arrow out of
// its side, and the session still finds the press on it. With `?bare` the
// page gives the editor no size, and it takes the one a canvas given none
// has.
import '@drawsmith/core/theme.css';
import '@drawsmith/core/fonts.css';
import { createDiagramStore } from '@drawsmith/core/edit';
import { fromMermaid } from '@drawsmith/core/mermaid';
import { renderSvg, type Scene } from '@drawsmith/core/svg';
import { createEditor } from '@drawsmith/dom/edit';
import { defaultLooks } from '@drawsmith/dom/overlay';
import { drawOverlays, type OverlayLooks } from '@drawsmith/dom/overlay/draw';
import architecture from '../../corpus/mermaid/flowchart/architecture.mmd?raw';

const SVG = 'http://www.w3.org/2000/svg';
const svg = document.querySelector('#editor') as SVGSVGElement;
if (new URLSearchParams(window.location.search).has('bare'))
  document.documentElement.dataset.bare = '';
const read = fromMermaid(architecture);
const store = createDiagramStore(read.status === 'ok' ? { doc: read.doc } : {});
const session = createEditor(svg, { store });
svg.setAttribute('tabindex', '0');

// One group takes the view, so pan and zoom never draw anything again.
const stage = document.createElementNS(SVG, 'g');
const picture = document.createElementNS(SVG, 'g');
const over = document.createElementNS(SVG, 'g');
stage.append(picture, over);
svg.append(stage);
session.viewport.subscribe(view =>
  stage.setAttribute(
    'transform',
    `translate(${view.x} ${view.y}) scale(${view.zoom})`
  )
);

let drawn: Scene | null = null;
session.subscribe(() => {
  const scene = session.getScene();
  if (scene === drawn) return;
  drawn = scene;
  picture.innerHTML = scene ? renderSvg(scene, { colors: 'page' }) : '';
  const inner = picture.firstElementChild;
  inner?.setAttribute('x', String(scene?.viewBox.x ?? 0));
  inner?.setAttribute('y', String(scene?.viewBox.y ?? 0));
});

/** The way out of each side, in degrees. */
const OUT: Record<string, number> = {
  top: 0,
  right: 90,
  bottom: 180,
  left: 270,
};
const looks: OverlayLooks =
  new URLSearchParams(window.location.search).get('points') === 'arrow'
    ? {
        ...defaultLooks,
        connectPoints: point =>
          point.port in OUT
            ? [
                {
                  type: 'path',
                  className: 'arrow-point',
                  d: 'M0 -7L6 5H-6Z',
                  transform: `rotate(${OUT[point.port]})`,
                },
              ]
            : point.default,
      }
    : defaultLooks;
drawOverlays(session, over, looks);

// The browser check drives the page through these, as it does the React
// editing page.
Object.assign(window, {
  editPage: { stores: [store], canvases: [{ getSession: () => session }] },
});
