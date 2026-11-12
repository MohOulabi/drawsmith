/**
 * The architecture parser (`architecture-beta`): groups, services, junctions
 * and edges between service sides. Every statement is one line, read by one
 * anchored pattern, so it is linear in the input.
 */
import type { Scan } from './scan';
import { skipDirective } from './scan';
import type { Source } from './source';
import { excerpt, lineAt, skipSpace, span, trimEndAt, warn } from './source';
import type {
  ArchEnd,
  ArchitectureDiagram,
  ArchSide,
  ArchStatement,
  Label,
} from './types';

const ID = String.raw`[^\s()\[\]{}:]+`;

/** `group id(icon)[Title] in parent` and the same for `service`. */
const BOX = new RegExp(
  String.raw`^(group|service)\s+(${ID})\s*(?:\(([^)]*)\))?\s*(?:\[([^\]]*)\])?\s*(?:in\s+(${ID}))?\s*$`,
  'd'
);
const JUNCTION = new RegExp(
  String.raw`^junction\s+(${ID})\s*(?:in\s+(${ID}))?\s*$`
);
/** `a:R --> L:b`, `a{group}:B <-[label]-> T:b`. */
const EDGE = new RegExp(
  String.raw`^(${ID})(\{group\})?\s*:\s*([LRTB])\s*(<?)-(?:\[([^\]]*)\])?-(>?)\s*([LRTB])\s*:\s*(${ID})(\{group\})?\s*$`,
  'd'
);

/** Lines longer than this are not tried against the patterns. */
const MAX_LINE = 4_000;

export function parseArchitecture(src: Source, sc: Scan): ArchitectureDiagram {
  const t = src.text;
  const h = sc.header as NonNullable<Scan['header']>;
  const directives = [...sc.directives];
  const body: ArchStatement[] = [];

  const rest = t.slice(h.restStart, h.restEnd).trim();
  if (rest)
    warn(
      src,
      'invalid-line',
      'warning',
      `Text after the header was skipped: "${excerpt(rest)}".`,
      span(src, skipSpace(t, h.restStart, h.restEnd), h.restEnd)
    );

  let n = sc.from;
  while (n < sc.to) {
    const l = lineAt(src, n);
    const a = skipSpace(t, l.start, l.end);
    const b = trimEndAt(t, a, l.end);
    n++;
    if (a === b) continue;
    const s = t.slice(a, b);
    const sp = span(src, a, b);
    if (s.startsWith('%%{')) {
      const next = skipDirective(src, n - 1, sc.to, directives);
      if (next >= 0) n = next;
      else if (src.streaming && sc.reachesEnd) break;
      continue;
    }
    if (s.startsWith('%%')) {
      body.push({ kind: 'comment', text: s.slice(2), span: sp });
      continue;
    }
    const acc = /^(accTitle|accDescr)\s*:(.*)$/.exec(s);
    if (acc) {
      body.push({
        kind: acc[1] as 'accTitle' | 'accDescr',
        text: (acc[2] as string).trim(),
        span: sp,
      });
      continue;
    }
    const label = (m: RegExpExecArray, g: number): Label | undefined => {
      const at = m.indices?.[g];
      const text = m[g];
      if (!at || text === undefined) return undefined;
      let x = a + at[0];
      let y = a + at[1];
      let quote: Label['quote'] = 'none';
      const inner = text.trim();
      x = skipSpace(t, x, y);
      y = trimEndAt(t, x, y);
      if (inner.length >= 2 && inner.startsWith('"') && inner.endsWith('"')) {
        quote = 'double';
        x++;
        y--;
      }
      return { text: t.slice(x, y), quote, span: span(src, x, y) };
    };
    const box = s.length <= MAX_LINE ? BOX.exec(s) : null;
    if (box) {
      const icon = box[3]?.trim();
      const title = label(box, 4);
      body.push({
        kind: box[1] as 'group' | 'service',
        id: box[2] as string,
        ...(icon ? { icon } : {}),
        ...(title ? { title } : {}),
        ...(box[5] ? { parent: box[5] } : {}),
        span: sp,
      });
      continue;
    }
    const junction = s.length <= MAX_LINE ? JUNCTION.exec(s) : null;
    if (junction) {
      body.push({
        kind: 'junction',
        id: junction[1] as string,
        ...(junction[2] ? { parent: junction[2] } : {}),
        span: sp,
      });
      continue;
    }
    const edge = s.length <= MAX_LINE ? EDGE.exec(s) : null;
    if (edge) {
      const end = (id: number, group: number, side: number): ArchEnd => {
        const at = edge.indices?.[id] ?? [0, 0];
        return {
          id: edge[id] as string,
          side: edge[side] as ArchSide,
          group: edge[group] !== undefined,
          span: span(src, a + at[0], a + at[1]),
        };
      };
      const title = label(edge, 5);
      body.push({
        kind: 'edge',
        from: end(1, 2, 3),
        to: end(8, 9, 7),
        startArrow: edge[4] === '<',
        endArrow: edge[6] === '>',
        ...(title ? { label: title } : {}),
        span: sp,
      });
      continue;
    }
    warn(
      src,
      'invalid-line',
      'warning',
      `Not an architecture statement; it was skipped: "${excerpt(s)}".`,
      sp
    );
  }

  return {
    type: 'architecture',
    keyword: h.keyword,
    headerSpan: h.span,
    fenced: sc.fenced,
    ...(sc.frontMatter ? { frontMatter: sc.frontMatter } : {}),
    directives,
    ...(sc.pending ? { pending: sc.pending } : {}),
    body,
    warnings: src.warnings,
  };
}
