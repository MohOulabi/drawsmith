import type { DiagramDoc } from '@drawsmith/core';
import {
  type RenderDiagramOptions,
  renderDiagram,
} from '@drawsmith/core/render';

export function element<T extends HTMLElement = HTMLElement>(id: string): T {
  const item = document.getElementById(id);
  if (!item) throw new Error(`Missing #${id}`);
  return item as T;
}

export function stage(title: string, help: string, controls: string) {
  element('title').textContent = title;
  element('help').textContent = help;
  element('controls').innerHTML = controls;
}

let version = 0;
export async function draw(doc: DiagramDoc, options: RenderDiagramOptions) {
  const current = ++version;
  const host = element('drawing');
  const result = await renderDiagram(doc, {
    colors: 'light',
    background: false,
    ...options,
  });
  if (current !== version) return;
  if (result.status !== 'ok') throw new Error('Could not draw the diagram.');
  const focus = document.activeElement?.getAttribute('data-drawsmith-id');
  const svg = new DOMParser().parseFromString(result.svg, 'image/svg+xml');
  host.replaceChildren(document.importNode(svg.documentElement, true));

  if (focus) {
    const node = host.querySelector<SVGElement>(
      `[data-drawsmith-id="${CSS.escape(focus)}"]`
    );
    node?.setAttribute('tabindex', '0');
    node?.focus({ preventScroll: true });
  }
}

export function actions(
  labels: Map<string, string>,
  choose: (id: string) => void,
  pressed?: (id: string) => boolean
) {
  const host = element('drawing');
  host.querySelector('svg')?.setAttribute('role', 'group');
  for (const node of host.querySelectorAll<SVGGElement>(
    '[data-drawsmith-part="node"]'
  )) {
    const id = node.dataset.drawsmithId;
    if (!id || !labels.has(id)) continue;
    node.setAttribute('role', 'button');
    node.setAttribute('tabindex', '0');
    node.setAttribute('aria-label', labels.get(id) ?? id);
    if (pressed) node.setAttribute('aria-pressed', String(pressed(id)));
    node.onclick = () => choose(id);
    node.onkeydown = event => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        choose(id);
      }
    };
  }
}
