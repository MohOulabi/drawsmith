/*
 * The platform's data turned into a Drawsmith document, one per view.
 * Pure functions with no React and no DOM, so the tests run them in Node.
 *
 * Each service is a node of one of the map's own shapes (`shapes.ts`),
 * its words written as runs: the name bold, then its owner and tier in the
 * monospace face. Each call is a line whose weight follows its traffic.
 * Frames group the nodes by team or by zone. Nothing carries a place: the
 * library lays every view out, and `placeFrom` writes those places back so
 * switching views moves each card from one place to the other.
 */

import type {
  DiagramDoc,
  DiagramEdge,
  DiagramGroup,
  DiagramNode,
  Geometry,
} from '@drawsmith/core';
import {
  CALLS,
  type Call,
  callId,
  SERVICES,
  type Service,
  TEAMS,
  teamById,
  ZONES,
} from '../data/system';
import { ATLAS } from './layout';

/** The views a person switches between. */
export type ViewId = 'team' | 'zone' | 'unhealthy';

export const VIEWS: readonly { id: ViewId; name: string; hint: string }[] = [
  { id: 'team', name: 'By team', hint: 'Who owns what' },
  { id: 'zone', name: 'By zone', hint: 'Where a request goes' },
  { id: 'unhealthy', name: 'Unhealthy', hint: 'What is wrong, and next to it' },
];

/** Every card is the same size, so the map reads as a grid of equals. */
export const CARD = { w: 252, h: 58 } as const;

/** The host shape each kind of thing is drawn with. */
export const SHAPE_OF: Readonly<Record<Service['kind'], `custom:${string}`>> = {
  service: 'custom:service',
  store: 'custom:store',
  queue: 'custom:queue',
};

/** A line's width for its traffic: 1 at 10 requests a second, rising
 *  with the logarithm to 3.5 at 5,000 and more. */
export function weightOf(rps: number): number {
  const t = Math.log10(Math.max(rps, 10) / 10) / Math.log10(500);
  return Math.round((1 + Math.min(1, t) * 2.5) * 100) / 100;
}

/** The calls busy enough to be drawn flowing: the top share by traffic. */
export function busiestCalls(calls: readonly Call[], count = 8): Set<string> {
  return new Set(
    [...calls]
      .sort((a, b) => b.rps - a.rps)
      .slice(0, count)
      .map(callId)
  );
}

/** The second line of a card: who owns it and how much it matters. */
export function ownerLine(service: Service): string {
  const team = teamById(service.team)?.name ?? service.team;
  return `${team.toLowerCase()} · t${service.tier}`;
}

function nodeOf(service: Service, group: string): DiagramNode {
  const owner = ownerLine(service);
  return {
    id: service.id,
    label: `${service.name}\n${owner}`,
    labelRuns: [
      { text: service.name, fontWeight: 600 },
      { text: `\n${owner}`, font: 'mono', fontScale: 0.78, textColor: 'slate' },
    ],
    shape: SHAPE_OF[service.kind],
    icon: service.icon,
    w: CARD.w,
    h: CARD.h,
    group,
    style: { align: 'left', iconPlace: 'before', iconColor: 'slate' },
    meta: { kind: service.kind },
  };
}

function edgeOf(call: Call): DiagramEdge {
  return {
    id: callId(call),
    from: call.from,
    to: call.to,
    style: { strokeWidth: weightOf(call.rps) },
    meta: { rps: call.rps },
  };
}

function frame(id: string, label: string): DiagramGroup {
  return { id, label, frame: true };
}

/** The group a service sits in for a view. */
export function groupOf(view: ViewId, service: Service): string {
  return view === 'zone' ? `zone:${service.zone}` : `team:${service.team}`;
}

export interface BuildOptions {
  /** For the unhealthy view: the services that are not well. They are
   *  shown with every service they call or are called by. */
  unwell?: ReadonlySet<string>;
  services?: readonly Service[];
  calls?: readonly Call[];
}

/** The services a view shows. */
export function servicesIn(
  view: ViewId,
  options: BuildOptions = {}
): Service[] {
  const services = options.services ?? SERVICES;
  if (view !== 'unhealthy') return [...services];
  const calls = options.calls ?? CALLS;
  const unwell = options.unwell ?? new Set<string>();
  const shown = new Set(unwell);
  for (const call of calls) {
    if (unwell.has(call.from)) shown.add(call.to);
    if (unwell.has(call.to)) shown.add(call.from);
  }
  return services.filter(s => shown.has(s.id));
}

/** The document a view draws, with no places: the library lays it out. */
export function buildDocument(
  view: ViewId,
  options: BuildOptions = {}
): DiagramDoc {
  const calls = options.calls ?? CALLS;
  const services = servicesIn(view, options);
  const ids = new Set(services.map(s => s.id));
  const used = new Set(services.map(s => groupOf(view, s)));
  const groups =
    view === 'zone'
      ? ZONES.map(z => frame(`zone:${z.id}`, z.name))
      : TEAMS.map(t => frame(`team:${t.id}`, t.name));
  return {
    version: 1,
    direction: 'LR',
    layout: ATLAS,
    nodes: services.map(s => nodeOf(s, groupOf(view, s))),
    edges: calls.filter(c => ids.has(c.from) && ids.has(c.to)).map(edgeOf),
    groups: groups.filter(g => used.has(g.id)),
    meta: { view },
  };
}

/**
 * The document with every node at the place a drawing gave it, so the
 * view opens with no layout and a switch from another view carries each
 * card across. Frames are left to fit round their members.
 */
export function placeFrom(doc: DiagramDoc, geometry: Geometry): DiagramDoc {
  const boxes = new Map(geometry.nodes.map(b => [b.id, b]));
  return {
    ...doc,
    nodes: doc.nodes.map(node => {
      const box = boxes.get(node.id);
      return box
        ? { ...node, x: Math.round(box.x), y: Math.round(box.y) }
        : node;
    }),
  };
}
