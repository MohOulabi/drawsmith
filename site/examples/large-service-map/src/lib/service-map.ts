// Stands in for your data: 2,000 services in 20 areas, made up so the
// page has something large to draw. Every service has its place saved. In
// your app, getServiceMap asks your API, such as
// fetch('/api/service-map').then(response => response.json()).

import type {
  DiagramDoc,
  DiagramEdge,
  DiagramGroup,
  DiagramNode,
} from '@drawsmith/core';

export async function getServiceMap(
  blocks = 20,
  side = 10
): Promise<DiagramDoc> {
  const nodes: DiagramNode[] = [];
  const edges: DiagramEdge[] = [];
  const groups: DiagramGroup[] = [];
  const w = 120;
  const h = 44;
  const gap = 40;
  const across = 5;
  const blockSize = side * (w + gap) + 80;
  for (let b = 0; b < blocks; b++) {
    const ox = (b % across) * blockSize;
    const oy = Math.floor(b / across) * blockSize;
    groups.push({ id: `area-${b}`, label: `Area ${b + 1}` });
    for (let row = 0; row < side; row++)
      for (let col = 0; col < side; col++) {
        const id = `s-${b}-${row}-${col}`;
        // [!mark placed:9] [!note Every node carries x, y, w and h, so no layout runs and the map opens at once.]
        nodes.push({
          id,
          label: `Service ${b * side * side + row * side + col + 1}`,
          group: `area-${b}`,
          x: ox + 40 + col * (w + gap),
          y: oy + 60 + row * (h + gap + 30),
          w,
          h,
        });
        if (col > 0)
          edges.push({
            id: `r-${id}`,
            from: `s-${b}-${row}-${col - 1}`,
            to: id,
          });
        else if (row > 0)
          edges.push({ id: `d-${id}`, from: `s-${b}-${row - 1}-0`, to: id });
      }
  }
  return { version: 1, nodes, edges, groups };
}
