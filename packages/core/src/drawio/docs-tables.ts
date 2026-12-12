/**
 * For tests only: the guide's tables of what is carried, written from the
 * module's own tables, so the page cannot drift from what the reader does.
 */
import {
  DRAWIO_HEADS,
  DRAWIO_JUMPS,
  DRAWIO_ROUTINGS,
  DRAWIO_SHAPES,
  type DrawioShapeRow,
} from './tables';

function target(row: DrawioShapeRow): string {
  switch (row.to) {
    case 'frame':
      return 'a frame with its title';
    case 'text':
      return 'its label, with no box';
    case 'image':
      return 'a plain rectangle (the picture is left out)';
    case 'icon':
      return '`icon`, the `actor` icon';
    default:
      return `\`${row.to}\``;
  }
}

function name(row: DrawioShapeRow): string {
  return `\`${row.drawio}\`${row.rounded ? ' with `rounded=1`' : ''}`;
}

/** The shape table, as the guide has it. */
export function shapesTable(): string {
  const rows = [
    '| draw.io shape | Drawn as | Fit |',
    '| --- | --- | --- |',
    ...DRAWIO_SHAPES.map(
      r =>
        `| ${name(r)} | ${target(r)} | ${r.fit === 'exact' ? 'exact' : 'nearest'} |`
    ),
    '| any other | `rect`, with an `unknown-shape` warning naming it | none |',
  ];
  return rows.join('\n');
}

/** The arrowhead table, as the guide has it. */
export function headsTable(): string {
  return [
    '| draw.io arrow | Filled | Not filled | Fit |',
    '| --- | --- | --- | --- |',
    ...DRAWIO_HEADS.map(
      r =>
        `| \`${r.drawio}\` | \`${r.filled}\` | \`${r.hollow}\` | ${r.fit === 'exact' ? 'exact' : 'nearest'} |`
    ),
  ].join('\n');
}

/** The routing table, as the guide has it. */
export function routingsTable(): string {
  return [
    '| draw.io `edgeStyle` | Routing | Fit |',
    '| --- | --- | --- |',
    '| absent | `straight` | exact |',
    ...DRAWIO_ROUTINGS.map(
      r =>
        `| \`${r.drawio}\` | \`${r.routing}\` | ${r.fit === 'exact' ? 'exact' : 'nearest'} |`
    ),
    '| any of them with `curved=1` | `curved` | exact |',
  ].join('\n');
}

/** The line jump table, as the guide has it. */
export function jumpsTable(): string {
  return [
    '| draw.io `jumpStyle` | Jumps | Fit |',
    '| --- | --- | --- |',
    '| absent | none | exact |',
    ...DRAWIO_JUMPS.map(
      r =>
        `| \`${r.drawio}\` | \`${r.jumps}\` | ${r.fit === 'exact' ? 'exact' : 'nearest'} |`
    ),
    '| any other | `arc` | nearest |',
  ].join('\n');
}
