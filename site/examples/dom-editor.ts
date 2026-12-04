import { coerceDoc } from '@drawsmith/core';
import { createDiagramStore } from '@drawsmith/core/edit';
import { renderSvg, type Scene } from '@drawsmith/core/svg';
import { createEditor } from '@drawsmith/dom/edit';

const SVG = 'http://www.w3.org/2000/svg';

function add(
  parent: Element,
  name: string,
  attributes: Record<string, string | number>
): SVGElement {
  const el = document.createElementNS(SVG, name);
  for (const [key, value] of Object.entries(attributes))
    el.setAttribute(key, String(value));
  parent.append(el);
  return el;
}

// An editor on one <svg>, with no framework. The session reads the pointer
// and the keys and changes the document. This file draws what it hands out.
export function startEditor(svg: SVGSVGElement, json: unknown) {
  // Any JSON is repaired into a valid document, which the store needs.
  const store = createDiagramStore({ doc: coerceDoc(json).doc });
  // In a page that scrolls, the wheel stays the page's until the canvas
  // is pressed.
  const session = createEditor(svg, { store, pressToPan: true });
  // The keys reach the session while the element has focus.
  svg.setAttribute('tabindex', '0');

  // One group takes the view, so pan and zoom never draw anything again.
  const stage = add(svg, 'g', {});
  const picture = add(stage, 'g', {});
  const over = add(stage, 'g', { fill: 'none', stroke: 'dodgerblue' });
  const place = (view = session.viewport.get()) =>
    stage.setAttribute(
      'transform',
      `translate(${view.x} ${view.y}) scale(${view.zoom})`
    );
  const offView = session.viewport.subscribe(place);
  place();

  let drawn: Scene | null = null;
  function paint() {
    // The scene is a new object only when something in it changed.
    const scene = session.getScene();
    if (scene !== drawn) {
      drawn = scene;
      picture.innerHTML = scene ? renderSvg(scene, { colors: 'page' }) : '';
      // Its own <svg>, put where the scene's view box says it is.
      const inner = picture.firstElementChild;
      inner?.setAttribute('x', String(scene?.viewBox.x ?? 0));
      inner?.setAttribute('y', String(scene?.viewBox.y ?? 0));
    }
    // The overlay: what is selected, its handles and the rectangle a drag
    // on empty canvas draws. Sizes are divided by the zoom to stay the
    // same on screen.
    const overlay = session.getOverlay();
    const px = 1 / overlay.zoom;
    over.replaceChildren();
    over.setAttribute('stroke-width', String(1.5 * px));
    for (const outline of overlay.selection) {
      if (outline.kind === 'edge') {
        const points = outline.points.map(p => `${p.x},${p.y}`).join(' ');
        add(over, 'polyline', { points, 'stroke-width': 4 * px, opacity: 0.4 });
      } else {
        const { x, y, w, h } = outline.box;
        add(over, 'rect', { x, y, width: w, height: h });
      }
    }
    for (const handle of overlay.handles)
      add(over, 'rect', {
        x: handle.x - 4 * px,
        y: handle.y - 4 * px,
        width: 8 * px,
        height: 8 * px,
        fill: 'white',
      });
    if (overlay.marquee) {
      const { x, y, w, h } = overlay.marquee;
      add(over, 'rect', {
        x,
        y,
        width: w,
        height: h,
        'stroke-dasharray': 4 * px,
      });
    }
  }
  const offSession = session.subscribe(paint);
  paint();

  return {
    session,
    store,
    stop() {
      offView();
      offSession();
      session.destroy();
      stage.remove();
    },
  };
}
