// The numbers that judge routes, for today's routes and the router's, as a
// Markdown table: bends per edge, crossings between edges, and edges drawn
// as one straight segment.
//
//   bun scripts/router/table.ts [fixture ...]
//
// With no names, every fixture.
import { routeEdges } from '../../src/router/index.ts';
import { bends, crossings } from '../../src/router/test-checks.ts';
import { fixtureNames, readFixture } from '../../src/router/test-fixtures.ts';
import type { RoutedEdge } from '../../src/router/types.ts';

function numbers(routes: RoutedEdge[]): string {
  const b = routes.reduce((s, r) => s + bends(r), 0);
  const straight = routes.filter(r => r.points.length === 2).length;
  return `${(b / Math.max(1, routes.length)).toFixed(2)} | ${crossings(routes)} | ${straight}`;
}

const names = process.argv.slice(2);
console.log(
  '| Fixture | Edges | Today: bends | crossings | straight | Router: bends | crossings | straight |'
);
console.log('| --- | --- | --- | --- | --- | --- | --- | --- |');
for (const name of names.length ? names : fixtureNames()) {
  const f = readFixture(name);
  const today = f.edges.map(e => ({
    id: e.id,
    points: f.current.get(e.id) ?? [],
  }));
  console.log(
    `| ${name} | ${f.edges.length} | ${numbers(today)} | ${numbers(routeEdges(f, f.options))} |`
  );
}
