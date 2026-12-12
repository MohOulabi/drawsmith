// @vitest-environment happy-dom
import { defineKind } from '@drawsmith/core';
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { doc, withStore } from './test-root';
import {
  choicesFor,
  type ExportChoices,
  type ExportContext,
  type Exporter,
  type ExportMade,
  type ExportOutcome,
  fitsLimits,
  inputRows,
  inputsFor,
  largestFittingScale,
  useExport,
} from './use-export';

afterEach(cleanup);

const DOC = doc({
  nodes: [
    { id: 'a', label: 'Start', x: 0, y: 0, w: 120, h: 60 },
    { id: 'b', label: 'End', x: 280, y: 0, w: 120, h: 60 },
  ],
  edges: [{ id: 'e', from: 'a', to: 'b' }],
});

/** Writes the ids of the nodes it is given, one a line. */
const IDS: Exporter = {
  id: 'ids',
  label: 'Node ids',
  extension: 'txt',
  grade: 'own',
  inputs: [
    {
      type: 'choice',
      id: 'case',
      label: 'Case',
      // Worked out from what is exported.
      choices: ({ doc }) => [
        { value: 'lower', label: 'Lower', note: `${doc.nodes.length} ids` },
        { value: 'upper', label: 'Upper' },
      ],
    },
  ],
  create: ({ doc, inputs }) => {
    const ids = doc.nodes.map(n => n.id).join('\n');
    return inputs.case === 'upper' ? ids.toUpperCase() : ids;
  },
};

const PICTURE: Exporter = {
  id: 'picture',
  label: 'Picture',
  extension: 'png',
  type: 'image/png',
  options: ['background', 'scale', 'marks'],
  create: ({ scale, background }) => `${scale} ${background}`,
};

const LIST = [IDS, PICTURE];

async function run(
  value: { run: (id: string, r?: object) => Promise<ExportOutcome> },
  id: string,
  request?: object
): Promise<ExportOutcome> {
  let out: ExportOutcome | undefined;
  await act(async () => {
    out = await value.run(id, request);
  });
  return out as ExportOutcome;
}

describe('useExport', () => {
  it('gives the exporters in force as data', () => {
    const { wrapper } = withStore(DOC);
    const { result } = renderHook(() => useExport(LIST), { wrapper });
    const [ids, picture] = result.current.exporters;
    expect(ids).toMatchObject({
      id: 'ids',
      type: 'text/plain',
      picture: false,
      grade: 'own',
      pages: false,
    });
    expect(ids?.inputs.map(i => i.id)).toEqual(['case']);
    // No live states on the canvas: `marks` does not apply.
    expect(picture).toMatchObject({
      picture: true,
      grade: 'whole',
      options: ['background', 'scale'],
    });
    expect(result.current.selected).toBe(0);
  });

  it("adds the exporter of the document's kind when it writes its text", () => {
    const steps = defineKind({
      name: 'custom:steps',
      write: d => d.nodes.map(n => n.label ?? n.id).join('\n'),
    });
    const { wrapper } = withStore(doc({ ...DOC, kind: 'custom:steps' }), {
      kinds: [steps],
    });
    const { result } = renderHook(() => useExport(LIST), { wrapper });
    expect(result.current.exporters.map(e => e.id)).toEqual([
      'ids',
      'picture',
      'custom:steps',
    ]);
  });

  it('makes a file through onExport, naming the exporter', async () => {
    const asked: string[] = [];
    const { wrapper } = withStore(DOC, {
      onExport: event => {
        asked.push(event.format);
        return {
          ...event.doc,
          nodes: event.doc.nodes.filter(n => n.id !== 'b'),
        };
      },
    });
    const { result } = renderHook(() => useExport(LIST), { wrapper });
    const out = await run(result.current, 'ids');
    expect(asked).toEqual(['ids']);
    expect(out).toMatchObject({
      status: 'made',
      exporter: 'ids',
      scope: 'diagram',
      content: 'a',
      inputs: { case: 'lower' },
      everyPage: false,
    });
    const made = out as ExportMade;
    expect(made.rows).toEqual([
      {
        id: 'case',
        label: 'Case',
        type: 'choice',
        value: 'lower',
        choices: [
          { value: 'lower', label: 'Lower', note: '1 ids' },
          { value: 'upper', label: 'Upper' },
        ],
      },
    ]);
  });

  it('gives a refusal by onExport as refused, making nothing', async () => {
    const create = vi.fn(() => 'x');
    const { wrapper } = withStore(DOC, { onExport: () => false });
    const { result } = renderHook(() => useExport([{ ...IDS, create }]), {
      wrapper,
    });
    expect(await run(result.current, 'ids')).toEqual({
      status: 'refused',
      exporter: 'ids',
    });
    expect(create).not.toHaveBeenCalled();
  });

  it('exports the selection when something is selected, unless asked for the whole', async () => {
    const { store, wrapper } = withStore(DOC);
    act(() => {
      store.select(['b']);
    });
    const { result } = renderHook(() => useExport(LIST), { wrapper });
    expect(result.current.selected).toBe(1);
    expect(await run(result.current, 'ids')).toMatchObject({
      scope: 'selection',
      content: 'b',
    });
    expect(
      await run(result.current, 'ids', {
        scope: 'diagram',
        inputs: { case: 'upper' },
      })
    ).toMatchObject({ scope: 'diagram', content: 'A\nB' });
  });

  it('gives a picture exporter only the choices it takes', async () => {
    const { wrapper } = withStore(DOC);
    const { result } = renderHook(() => useExport(LIST), { wrapper });
    const out = await run(result.current, 'picture', {
      choices: { scale: 3, background: false, colors: 'dark' },
    });
    expect(out).toMatchObject({
      status: 'made',
      content: '3 false',
      choices: { scale: 3, background: false, colorMode: 'light' },
    });
  });

  it('says a failure in the exporter, and an exporter not there', async () => {
    const { wrapper } = withStore(DOC);
    const broken: Exporter = {
      ...IDS,
      create: () => {
        throw new Error('no paper');
      },
    };
    const { result } = renderHook(() => useExport([broken]), { wrapper });
    expect(await run(result.current, 'ids')).toEqual({
      status: 'failed',
      exporter: 'ids',
      reason: 'no paper',
    });
    expect(await run(result.current, 'nothing')).toMatchObject({
      status: 'failed',
      exporter: 'nothing',
    });
  });

  it('tells onExported what left, only when told it left', async () => {
    const onExported = vi.fn();
    const { wrapper } = withStore(DOC, { onExported });
    const { result } = renderHook(() => useExport(LIST), { wrapper });
    const out = await run(result.current, 'ids');
    expect(onExported).not.toHaveBeenCalled();
    act(() => {
      result.current.exported(out as ExportMade);
    });
    expect(onExported).toHaveBeenCalledTimes(1);
    expect(onExported.mock.calls[0]?.[0]).toMatchObject({
      exporter: 'ids',
      scope: 'diagram',
      inputs: { case: 'lower' },
      content: 'a\nb',
    });
  });

  it('writes every page of a file, each through onExport', async () => {
    const asked: string[] = [];
    const { wrapper } = withStore(DOC, {
      onExport: event => {
        asked.push(event.doc.nodes.map(n => n.id).join(','));
        return event.doc;
      },
    });
    const every: Exporter = {
      id: 'pages',
      label: 'Pages',
      extension: 'txt',
      pages: 'every',
      create: ({ file, doc }) =>
        file ? `${file.pages.length} pages` : `${doc.nodes.length} nodes`,
    };
    const { result } = renderHook(() => useExport([every]), { wrapper });
    const file = {
      version: 1 as const,
      pages: [
        { id: 'page:1', doc: DOC },
        { id: 'page:2', doc: doc({ nodes: [{ id: 'z' }] }) },
      ],
    };
    const out = await run(result.current, 'pages', {
      pages: { file, current: 'page:1' },
    });
    expect(out).toMatchObject({ content: '2 pages', everyPage: true });
    expect(asked).toEqual(['a,b', 'z']);
    expect(await run(result.current, 'pages')).toMatchObject({
      content: '2 nodes',
      everyPage: false,
    });
  });
});

describe("the picture's choices", () => {
  const chosen: ExportChoices = {
    background: false,
    colors: 'dark',
    scale: 3,
    marks: false,
  };

  it('gives an exporter only the choices it takes, the rest as before', async () => {
    expect(choicesFor({}, chosen, 'light', true)).toEqual({
      background: true,
      colorMode: 'light',
      scale: 1,
      marks: true,
    });
    expect(
      choicesFor(
        { options: ['background', 'colors', 'scale', 'marks'] },
        chosen,
        'light',
        true
      )
    ).toEqual({ background: false, colorMode: 'dark', scale: 3, marks: false });
    // Live states are drawn when the canvas has none to leave out.
    expect(
      choicesFor({ options: ['marks'] }, chosen, 'light', false).marks
    ).toBe(true);
    // As on the canvas follows the canvas.
    expect(
      choicesFor(
        { options: ['colors'] },
        { ...chosen, colors: 'canvas' },
        'dark',
        false
      ).colorMode
    ).toBe('dark');
  });

  it('names the largest scale within the limits, or none', async () => {
    const box = { x: 0, y: 0, w: 3000, h: 2000 };
    const png = { maxPixels: 40_000_000, maxSide: 16_384 };
    expect(fitsLimits(box, 2, png)).toBe(true);
    expect(fitsLimits(box, 3, png)).toBe(false);
    expect(largestFittingScale(box, png)).toBe(2);
    expect(largestFittingScale({ ...box, w: 9000 }, png)).toBe(1);
    expect(largestFittingScale({ ...box, w: 17_000 }, png)).toBeNull();
    expect(largestFittingScale(box, {})).toBe(3);
  });
});

describe("an exporter's own inputs", () => {
  const context: Omit<ExportContext, 'inputs'> = {
    doc: { version: 1, nodes: [{ id: 'a' }], edges: [] },
    session: null,
    scene: null,
    colorMode: 'light',
    background: true,
    scale: 1,
  };
  const exporter: Pick<Exporter, 'inputs'> = {
    inputs: [
      {
        type: 'choice',
        id: 'detail',
        label: 'Detail',
        choices: [
          { value: 'short', label: 'Short' },
          { value: 'full', label: 'Full' },
        ],
        initial: 'full',
      },
      {
        type: 'choice',
        id: 'order',
        label: 'Order',
        choices: [
          { value: 'drawn', label: 'As drawn' },
          { value: 'named', label: 'By name' },
        ],
      },
      {
        type: 'choice',
        id: 'size',
        label: 'Size',
        choices: [
          { value: 'one', label: 'One' },
          { value: 'many', label: 'Many' },
        ],
        // Worked out from what is exported and the inputs before it.
        initial: async c =>
          c.doc.nodes.length > 1 || c.inputs.detail === 'short'
            ? 'many'
            : 'one',
      },
    ],
  };

  it('start at their initial value, or their first choice', async () => {
    expect(await inputsFor(exporter, context)).toEqual({
      detail: 'full',
      order: 'drawn',
      size: 'one',
    });
    expect(await inputsFor({}, context)).toEqual({});
    expect(await inputsFor(undefined, context)).toEqual({});
  });

  it('keep what was chosen while it is still one of the choices', async () => {
    expect(
      await inputsFor(exporter, context, { detail: 'short', order: 'named' })
    ).toEqual({ detail: 'short', order: 'named', size: 'many' });
    expect(
      await inputsFor(exporter, context, { detail: 'gone', size: 3 })
    ).toEqual({ detail: 'full', order: 'drawn', size: 'one' });
  });

  it('pass over an initial value that is not offered, and a kind not known', async () => {
    const odd = {
      inputs: [
        { ...exporter.inputs?.[0], initial: 'neither' },
        { type: 'number', id: 'margin', label: 'Margin' },
      ],
    } as unknown as Pick<Exporter, 'inputs'>;
    expect(await inputsFor(odd, context)).toEqual({ detail: 'short' });
  });

  it('work out choices given as a function, leaving out an input with none', async () => {
    const rows = await inputRows(
      {
        inputs: [
          {
            type: 'choice',
            id: 'count',
            label: 'Count',
            choices: async c => [
              { value: 'n', label: `${c.doc.nodes.length}`, note: 'nodes' },
            ],
          },
          { type: 'choice', id: 'none', label: 'None', choices: () => [] },
        ],
      },
      context
    );
    expect(rows).toEqual([
      {
        id: 'count',
        label: 'Count',
        type: 'choice',
        value: 'n',
        choices: [{ value: 'n', label: '1', note: 'nodes' }],
      },
    ]);
  });
});
