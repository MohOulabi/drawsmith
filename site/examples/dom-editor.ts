import { coerceDoc } from '@drawsmith/core';
import { createDiagramStore } from '@drawsmith/core/edit';
import { renderSvg, type Scene } from '@drawsmith/core/svg';
import { createEditor } from '@drawsmith/dom/edit';
import { drawOverlays } from '@drawsmith/dom/overlay/draw';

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
  }
  // What goes over it, the selection, its handles and the rest, drawn as
  // the React canvas draws it and kept in step with the session.
  const offOverlay = drawOverlays(session, stage);

  const offSession = session.subscribe(paint);
  paint();

  return {
    session,
    store,
    stop() {
      offView();
      offSession();
      offOverlay();
      session.destroy();
      stage.remove();
    },
  };
}
