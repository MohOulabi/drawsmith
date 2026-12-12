/* `drawsmith layout`: each document laid out with layoutDoc, measured as
   renderDiagram measures, and the nodes' positions written into it.

   What is written follows how layoutDoc chose to lay the document out:
   - `layered` (no node had a position, or --fresh): every visible node,
     and the bounds of every group that holds a node are taken off, so its
     frame is fitted round where its members now are, as the editor's Auto
     layout does; a fresh layout fits it so, and the document drawn again
     shows the same frame. A group holding no node keeps its bounds, which
     a fresh layout draws it at. A group with `stack` keeps its bounds too,
     which say only where it stands, and the nodes it holds get no
     position, since their places are always the stack's.
   - `arranged` (some nodes had positions): only the nodes the layout keeper
     placed; nodes with positions never move.
   - `positions` (every visible node had one): nothing; it is laid out
     already.
   - `sequence` and `radial`: nothing; those layouts place everything the
     same way every time and read no positions back (a radial layout
     ignores them, and a sequence diagram keeps them only when every
     message has a `y` as well).
   - a document with swimlanes (`laneRefusal`) laid out `layered`:
     nothing, with a `lanes-kept` note, since taking the bounds off its
     lanes would take them apart; this holds until a layout for lanes
     exists.
   - `tree`: nothing; a tree is laid out the same way every time, and its
     lines to the children of a parent share a trunk only when it is laid
     out, while a document whose every node has a position is drawn as
     given with its edges routed one by one.
   Positions are whole units, as the editor writes them. A document read
   from JSON keeps its text as it was, byte for byte, except for the
   positions and the bounds taken off (see writeNodePlaces and
   dropGroupBounds), so the difference shows only those. */

import type { DiagramDoc } from '@drawsmith/core';
import type { DiagramPage } from '@drawsmith/core/file';
import type { LayoutOptions } from '../args';
import { commonFolder, type Input, OutputPlan, outputPath } from '../files';
import { dropGroupBounds, writeNodePlaces } from '../json-position';
import { onPage } from '../pages';
import type { FileReport, Problem } from '../report';
import {
  atPath,
  emptyProblem,
  failed,
  isEmptyDoc,
  markUnsupported,
  mermaidProblem,
  readJson,
  readSource,
} from '../source';
import type { Context } from './context';
import { stableJson } from './convert';
import { writePlanned } from './write';

/** A node's new place, in whole units. */
export interface Place {
  id: string;
  x: number;
  y: number;
}

/**
 * Writes places into the nodes of a document read from JSON, changing
 * only `x` and `y` and keeping every other key where it was. True when
 * anything changed.
 */
export function writePlaces(doc: unknown, places: readonly Place[]): boolean {
  const nodes = (doc as { nodes?: unknown } | null)?.nodes;
  if (!Array.isArray(nodes)) return false;
  const byId = new Map<string, Record<string, unknown>>();
  for (const node of nodes)
    if (node && typeof node === 'object' && typeof node.id === 'string')
      byId.set(node.id, node as Record<string, unknown>);
  let changed = false;
  for (const place of places) {
    const node = byId.get(place.id);
    if (!node) continue;
    if (node.x !== place.x || node.y !== place.y) {
      node.x = place.x;
      node.y = place.y;
      changed = true;
    }
  }
  return changed;
}

/** The groups that hold a node, at any depth. */
function holdingNodes(doc: DiagramDoc): Set<string> {
  const parent = new Map((doc.groups ?? []).map(g => [g.id, g.group]));
  const out = new Set<string>();
  for (const n of doc.nodes)
    for (
      let at = n.group, d = 0;
      at !== undefined && !out.has(at) && d < 1000;
      at = parent.get(at), d++
    )
      out.add(at);
  // A stacking group's bounds say where it stands, whatever it holds.
  for (const g of doc.groups ?? [])
    if (g.layout?.name === 'stack') out.delete(g.id);
  return out;
}

/** The nodes a stack holds directly, other than backdrops:
 *  their places are the stack's, so none is written. */
function stackMembers(doc: DiagramDoc): Set<string> {
  const stacks = new Set(
    (doc.groups ?? []).filter(g => g.layout?.name === 'stack').map(g => g.id)
  );
  return new Set(
    doc.nodes
      .filter(n => n.group !== undefined && stacks.has(n.group) && !n.backdrop)
      .map(n => n.id)
  );
}

/** Takes the bounds off the named groups of a document. */
function dropBounds(doc: DiagramDoc, ids: ReadonlySet<string>): void {
  if (!doc.groups) return;
  doc.groups = doc.groups.map(g => {
    if (!ids.has(g.id)) return g;
    const { x: _x, y: _y, w: _w, h: _h, ...rest } = g;
    return rest;
  });
}

export async function layout(
  options: LayoutOptions,
  ctx: Context
): Promise<FileReport[]> {
  const plan = new OutputPlan(ctx.inputs);
  const base = commonFolder(ctx.inputs);
  const tools = await loadTools(ctx.options);
  const reports: FileReport[] = [];
  for (const input of ctx.inputs) {
    const report = await layoutOne(input, options, ctx, plan, base, tools);
    ctx.printer.file(report);
    reports.push(report);
  }
  return reports;
}

type Tools = Awaited<ReturnType<typeof loadTools>>;

/** The layout and measuring code, loaded only for this command, with the
 *  host's definitions and theme as `renderDiagram` would draw with them. */
async function loadTools(given: Context['options']) {
  const [core, svg, text, faces, layoutEntry, validate, mermaid, file, edit] =
    await Promise.all([
      import('@drawsmith/core'),
      import('@drawsmith/core/svg'),
      import('@drawsmith/core/text'),
      import('@drawsmith/core/text/faces/default'),
      import('@drawsmith/core/layout'),
      import('@drawsmith/core/validate'),
      import('@drawsmith/core/mermaid'),
      import('@drawsmith/core/file'),
      import('@drawsmith/core/edit'),
    ]);
  const base = text.createTableMeasurer(faces.DEFAULT_FACES);
  const fontSet = given.fontSet;
  const sets = fontSet ? await import('@drawsmith/core/font-set') : undefined;
  const themes =
    fontSet && Object.keys(fontSet.keys).length
      ? await import('@drawsmith/core/theme')
      : undefined;
  const theme =
    fontSet && themes
      ? themes.fontSetTheme(fontSet, given.theme ?? themes.DEFAULT_THEME)
      : given.theme;
  return {
    // Layout routes to the outlines the scene draws: on the theme's corners.
    shapes: core.withCorners(
      core.shapeRegistry(core.shapesWithKinds(given.shapes, given.kinds)),
      theme?.node.radii
    ),
    measure: svg.measure,
    measurer: fontSet && sets ? sets.fontSetMeasurer(fontSet, base) : base,
    measureWith: {
      ...(theme ? { theme } : {}),
      ...(given.icons ? { icons: given.icons } : {}),
      ...(given.nodeSize ? { nodeSize: given.nodeSize } : {}),
      ...(given.defaultLayout ? { defaultLayout: given.defaultLayout } : {}),
      ...(given.kinds ? { kinds: given.kinds } : {}),
    },
    layoutWith: {
      ...(given.layouts ? { layouts: given.layouts } : {}),
      ...(given.defaultLayout ? { defaultLayout: given.defaultLayout } : {}),
      ...(given.kinds ? { kinds: given.kinds } : {}),
      ...(given.stackLeavesOver !== undefined
        ? { stackLeavesOver: given.stackLeavesOver }
        : {}),
    },
    layoutDoc: layoutEntry.layoutDoc,
    validateDoc: validate.validateDoc,
    validateFile: validate.validateFile,
    isDiagramFile: file.isDiagramFile,
    fromMermaid: mermaid.fromMermaid,
    laneRefusal: edit.laneRefusal,
  };
}

async function layoutOne(
  input: Input,
  options: LayoutOptions,
  ctx: Context,
  plan: OutputPlan,
  base: string | undefined,
  tools: Tools
): Promise<FileReport> {
  const source = await readSource(input, ctx.io, options.from);
  if (!source.ok) return source.report;
  const problems: Problem[] = [];

  let doc: DiagramDoc;
  let pages: DiagramPage[] | undefined;
  if (source.kind === 'mermaid') {
    if (options.write)
      return failed(input, [
        {
          severity: 'error',
          code: 'overwrites-input',
          message:
            '--write would replace Mermaid text with a document; write it to a folder with --out instead.',
        },
      ]);
    const imported = tools.fromMermaid(source.text);
    problems.push(...imported.warnings.map(mermaidProblem));
    if (imported.status === 'unsupported') {
      markUnsupported(problems, imported.keyword, true);
      return failed(input, problems);
    }
    if (imported.status === 'empty' || isEmptyDoc(imported.doc)) {
      problems.push(
        emptyProblem(imported.status === 'empty' ? imported.reason : 'empty')
      );
      return failed(input, problems);
    }
    doc = imported.doc;
  } else {
    const json = readJson(source.text);
    if (!json.ok) return failed(input, [json.problem]);
    // Positions are written into the file as it is, so it must be a valid
    // document or file first; repairing it would change more than the
    // positions.
    if (source.kind === 'drawsmith' || tools.isDiagramFile(json.value)) {
      const valid = tools.validateFile(json.value);
      if (!valid.ok) {
        for (const issue of valid.issues)
          problems.push(
            onPage(
              atPath(
                { severity: 'error', code: issue.code, message: issue.message },
                issue.path,
                json.locate
              ),
              pageId(json.value, issue.path)
            )
          );
        return failed(input, problems);
      }
      pages = valid.file.pages;
      doc = (pages[0] as (typeof pages)[number]).doc;
    } else {
      const valid = tools.validateDoc(json.value);
      if (!valid.ok) {
        for (const issue of valid.issues)
          problems.push(
            atPath(
              { severity: 'error', code: issue.code, message: issue.message },
              issue.path,
              json.locate
            )
          );
        return failed(input, problems);
      }
      doc = valid.doc;
    }
  }

  let text: string;
  if (pages) {
    text = source.text;
    for (const [at, page] of pages.entries()) {
      const laid = await placesOf(page.doc, options, tools, problems, page.id);
      if (!laid) return failed(input, problems);
      const steps = ['pages', at, 'doc'];
      text = dropGroupBounds(
        writeNodePlaces(text, laid.places, steps),
        laid.unbound,
        steps
      );
    }
  } else {
    const laid = await placesOf(doc, options, tools, problems, undefined);
    if (!laid) return failed(input, problems);
    // A document read from JSON keeps its own text, so the change is only
    // the positions and bounds; one read from Mermaid is written out whole.
    if (source.kind !== 'mermaid')
      text = dropGroupBounds(
        writeNodePlaces(source.text, laid.places),
        laid.unbound
      );
    else {
      writePlaces(doc, laid.places);
      dropBounds(doc, laid.unbound);
      text = stableJson(doc);
    }
  }
  const changed = text !== source.text;

  const outputs: string[] = [];
  if (options.write && input.path) {
    if (!changed)
      return { file: input.shown, status: 'unchanged', outputs, problems };
    const ok = await writePlanned(
      ctx,
      undefined,
      input,
      input.path,
      text,
      outputs,
      problems
    );
    return {
      file: input.shown,
      status: ok ? 'ok' : 'failed',
      outputs,
      problems,
    };
  }
  const name =
    source.kind !== 'mermaid' && input.path
      ? (input.path.split(/[\\/]/).pop() as string)
      : `${input.stem}.drawsmith.json`;
  const path =
    input.path && options.out !== undefined
      ? outputPath(input, name, options.out, base, ctx.io.cwd)
      : undefined;
  const ok = await writePlanned(
    ctx,
    plan,
    input,
    path,
    text,
    outputs,
    problems
  );
  return { file: input.shown, status: ok ? 'ok' : 'failed', outputs, problems };
}

/** The id a file's page at the start of `path` has, as the file names
 *  it. */
function pageId(value: unknown, path: string): string | undefined {
  const at = /^pages\[(\d+)\]/.exec(path)?.[1];
  const list = (value as { pages?: unknown } | null)?.pages;
  const page = Array.isArray(list) ? list[Number(at)] : undefined;
  const id = (page as { id?: unknown } | null | undefined)?.id;
  return typeof id === 'string' ? id : undefined;
}

/**
 * Lays one document out and gives the places to write and the groups
 * whose bounds to take off, what was said added to `problems`, each
 * naming `page` when there is one. Undefined when it could not be laid
 * out.
 */
async function placesOf(
  doc: DiagramDoc,
  options: LayoutOptions,
  tools: Tools,
  problems: Problem[],
  page: string | undefined
): Promise<{ places: Place[]; unbound: Set<string> } | undefined> {
  const measured = tools.measure(doc, {
    shapes: tools.shapes,
    measurer: tools.measurer,
    ...tools.measureWith,
  });
  const laid = await tools.layoutDoc(doc, measured.sizes, {
    shapes: tools.shapes,
    worker: false,
    ...tools.layoutWith,
    ...(options.fresh ? { positions: 'fresh' as const } : {}),
  });
  for (const n of [...measured.notes, ...laid.notes])
    problems.push(
      onPage(
        {
          severity: 'warning',
          code: n.code,
          message: n.message,
          ...(n.id !== undefined ? { id: n.id } : {}),
        },
        page
      )
    );
  if (!laid.ok) {
    problems.push(
      onPage(
        {
          severity: 'error',
          code: 'invalid',
          message: 'The document could not be laid out.',
        },
        page
      )
    );
    return undefined;
  }

  // A fresh layout would take the bounds off the lanes of a swimlane
  // diagram and so take them apart: such a document is left as it is.
  const kept = laid.method === 'layered' ? tools.laneRefusal(doc) : null;
  if (kept) {
    problems.push(
      onPage(
        { severity: kept.severity, code: kept.code, message: kept.message },
        page
      )
    );
    return { places: [], unbound: new Set<string>() };
  }

  let ids: Set<string> | undefined;
  if (laid.method === 'layered') ids = undefined;
  else if (laid.method === 'arranged')
    ids = new Set([
      ...(laid.arranged?.placed ?? []),
      ...(laid.arranged?.moved ?? []),
    ]);
  else ids = new Set();
  if (laid.method.startsWith('custom:'))
    problems.push(
      onPage(
        {
          severity: 'info',
          code: 'not-positioned',
          message: `A diagram laid out by the host's own layout (${laid.method}) is laid out by it every time, so no positions are written.`,
        },
        page
      )
    );
  else if (
    laid.method === 'sequence' ||
    laid.method === 'radial' ||
    laid.method === 'tree'
  )
    problems.push(
      onPage(
        {
          severity: 'info',
          code: 'not-positioned',
          message: `A ${laid.method === 'sequence' ? 'sequence diagram' : laid.method === 'tree' ? 'tree' : 'mind map'} is laid out the same way every time, so no positions are written.`,
        },
        page
      )
    );
  const members = stackMembers(doc);
  const places: Place[] = laid.geometry.nodes
    .filter(b => (!ids || ids.has(b.id)) && !members.has(b.id))
    .map(b => ({ id: b.id, x: Math.round(b.x), y: Math.round(b.y) }));
  const unbound =
    laid.method === 'layered' ? holdingNodes(doc) : new Set<string>();
  return { places, unbound };
}
