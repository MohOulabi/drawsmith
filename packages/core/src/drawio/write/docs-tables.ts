/**
 * For tests only: the writing guide's tables, made from the tables the
 * writer writes by, so the page cannot drift from what it writes.
 */
import { ARROW_HEADS, BUILTIN_SHAPES, EDGE_JUMPS } from '../../model/constants';
import { writeHead, writeJump, writeShape } from '../tables';

/** How a built-in is written and what it reads back as, as the guide
 *  has it. */
export function writtenShapesTable(): string {
  const back = (to: string): string =>
    to === 'text' ? 'a label with no box' : `\`${to}\``;
  return [
    '| Shape | Written as | Reads back as | Fit |',
    '| --- | --- | --- | --- |',
    ...BUILTIN_SHAPES.map(shape => {
      const w = writeShape(shape);
      return `| \`${shape}\` | \`${w.row.drawio}\`${w.row.rounded ? ' with `rounded=1`' : ''} | ${back(w.row.to)} | ${w.fit === 'exact' ? 'exact' : 'nearest'} |`;
    }),
  ].join('\n');
}

/** How an arrowhead is written, as the guide has it. */
export function writtenHeadsTable(): string {
  return [
    '| Head | Written as | Fit |',
    '| --- | --- | --- |',
    ...ARROW_HEADS.map(head => {
      const w = writeHead(head);
      return `| \`${head}\` | \`${w?.drawio}\`, ${w?.filled ? 'filled' : 'not filled'} | ${w?.fit === 'exact' ? 'exact' : 'nearest'} |`;
    }),
  ].join('\n');
}

/** How a line's jumps are written, as the guide has it. */
export function writtenJumpsTable(): string {
  return [
    '| Jumps | Written as | Fit |',
    '| --- | --- | --- |',
    ...EDGE_JUMPS.map(
      jumps =>
        `| \`${jumps}\` | ${jumps === 'none' ? 'no `jumpStyle`' : `\`jumpStyle=${writeJump(jumps)}\``} | exact |`
    ),
  ].join('\n');
}
