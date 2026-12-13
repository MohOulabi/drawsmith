// What the home page makes while the site is built, once for each
// language: a still picture of every diagram it shows (an SVG string from
// the engine's own `renderDiagram`), its code coloured, and each diagram's
// document in the forms the format tabs show. The page is whole with this
// alone, with scripts off; the live parts take over in the browser.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { DiagramDoc, ShapeDefinition } from '@drawsmith/core';
import { fromDrawio } from '@drawsmith/core/drawio';
import { fromMermaid } from '@drawsmith/core/mermaid';
import { fromPlantUML } from '@drawsmith/core/plantuml';
import { renderDiagram } from '@drawsmith/core/render';
import type { SceneTransform } from '@drawsmith/core/svg';
import { LINEWEIGHT_THEME } from '@/lib/lineweight-theme';
import { COPY, type Lang } from './copy';
import { sampleFlow, stepShapes } from './flow-steps';
import { layDoc, PANE_WIDTH } from './formats';
import {
  type CodeLang,
  type CodeLines,
  highlighterFor,
  tokensOf,
} from './highlight';
import { paint } from './paint';
import {
  BRING_FORMATS,
  type BringFormat,
  checkoutDoc,
  correctedMermaid,
  DELIVERY,
  DELIVERY_COLOURS,
  KINDS,
  type Kind,
  ORDER_COLOURS,
  ORDER_FLOW,
  REPLY,
  REPLY_COLOURS,
  replyFor,
  replyText,
} from './sources';

const SNIPPETS = join(process.cwd(), 'home/snippets');

/** Code laid out for a pane at the page's width and at a phone's. */
export interface CodePair {
  wide: CodeLines;
  narrow: CodeLines;
}

/** A diagram as the format tabs show it: its document, laid out for the
 *  pane and coloured, its Mermaid where it has one, and the document as
 *  compact JSON for the live drawing. */
export interface FormatsBuilt {
  json: CodePair;
  mermaid?: CodeLines;
  doc: string;
}

/** A diagram drawn and shown with its source. */
export interface ShownBuilt extends FormatsBuilt {
  still: string;
}

/** One source of the order flow, coloured, and what its reader draws. */
export interface BringBuilt {
  code: CodeLines;
  still: string;
}

/** How each source of the order flow is coloured. Shiki has no PlantUML
 *  grammar, so that text is shown plain. */
const BRING_LANG: Record<BringFormat, CodeLang> = {
  mermaid: 'mermaid',
  plantuml: 'text',
  drawio: 'xml',
  json: 'json',
};

/** The snippet files the page shows, by name. */
export const SNIPPET_FILES = {
  render: ['render.ts', 'tsx'],
  view: ['view.tsx', 'tsx'],
  edit: ['edit.tsx', 'tsx'],
  picture: ['picture.ts', 'tsx'],
  cli: ['render-docs.sh', 'sh'],
  workflow: ['workflow.tsx', 'tsx'],
  lineweight: ['theme-lineweight.tsx', 'tsx'],
  dark: ['theme-dark.tsx', 'tsx'],
  blueprint: ['theme-blueprint.tsx', 'tsx'],
  classic: ['theme-classic.tsx', 'tsx'],
} as const satisfies Record<string, readonly [string, CodeLang]>;

/** A snippet's name. */
export type SnippetName = keyof typeof SNIPPET_FILES;

/** Everything the page made for one language. */
export interface HomeBuilt {
  lang: Lang;
  reply: { wide: CodeLines; narrow: CodeLines; still: string };
  render: FormatsBuilt & { svg: string; bytes: number; head: CodeLines };
  view: { still: string };
  edit: { still: string };
  files: { still: string };
  themes: { still: string };
  kinds: Record<Kind['id'], ShownBuilt>;
  bring: Record<BringFormat, BringBuilt>;
  rtl: Record<Lang, ShownBuilt>;
  flow: { still: string };
  snippets: Record<SnippetName, CodeLines>;
}

/** One diagram drawn as an SVG string, in the page's colours. */
async function draw(
  source: string | DiagramDoc,
  idPrefix: string,
  title: string,
  options: {
    colours?: Parameters<typeof paint>[0];
    shapes?: ShapeDefinition[];
  } = {}
): Promise<string> {
  const transformScene: SceneTransform | undefined = options.colours
    ? paint(options.colours)
    : undefined;
  const result = await renderDiagram(source, {
    colors: 'page',
    theme: LINEWEIGHT_THEME,
    idPrefix,
    title,
    ...(transformScene ? { transformScene } : {}),
    ...(options.shapes ? { shapes: options.shapes } : {}),
  });
  if (result.status !== 'ok')
    throw new Error(
      `a home page diagram did not draw: ${idPrefix} ${result.status}`
    );
  return result.svg;
}

/** The document Mermaid text reads to, as compact JSON text. */
function documentOf(mermaid: string): string {
  const read = fromMermaid(mermaid);
  if (read.status !== 'ok')
    throw new Error(`a home page diagram did not read: ${read.status}`);
  return JSON.stringify(read.doc);
}

/**
 * The document a source of the order flow reads to, by that format's own
 * reader. The section says each drawing is what its reader makes of the
 * text beside it, so a reader that warns about anything stops the build
 * rather than show a drawing that lost part of its source.
 */
async function readOrderFlow(format: BringFormat): Promise<DiagramDoc> {
  const text = ORDER_FLOW[format];
  const read =
    format === 'mermaid'
      ? fromMermaid(text)
      : format === 'plantuml'
        ? fromPlantUML(text)
        : format === 'drawio'
          ? await fromDrawio(text)
          : { status: 'ok' as const, doc: JSON.parse(text), warnings: [] };
  if (read.status !== 'ok')
    throw new Error(`the ${format} order flow did not read: ${read.status}`);
  if (read.warnings.length)
    throw new Error(
      `the ${format} order flow read with warnings: ${JSON.stringify(read.warnings)}`
    );
  return read.doc;
}

/** The first lines of an SVG string, one element to a line, cut to fit. */
function headOf(svg: string, lines = 9, width = 66): string {
  const parts = svg
    .replace(/<desc[\s\S]*?<\/desc>/, '<desc>…</desc>')
    .replace(/></g, '>\n<')
    .split('\n')
    .slice(0, lines)
    .map(l => (l.length > width ? `${l.slice(0, width - 1)}…` : l));
  return `${parts.join('\n')}\n…`;
}

/** Everything the home page shows in `lang`, made once per build. */
export async function buildHome(lang: Lang): Promise<HomeBuilt> {
  const h = await highlighterFor(['tsx', 'sh', 'json', 'mermaid', 'xml']);
  const t = COPY[lang];
  const code = (text: string, l: CodeLang) => tokensOf(h, text, l);
  const pair = (json: string, width: number): CodePair => ({
    wide: code(layDoc(JSON.parse(json), width).text, 'json'),
    narrow: code(layDoc(JSON.parse(json), PANE_WIDTH.phone).text, 'json'),
  });
  const rtl = lang === 'ar';

  const replySvg = await draw(
    REPLY[lang].mermaid,
    `home-reply-${lang}`,
    t.stage.canvasTitle,
    {
      colours: REPLY_COLOURS,
    }
  );
  const corrected = correctedMermaid(REPLY[lang]);
  const correctedStill = (id: string) =>
    draw(corrected, `home-${id}-${lang}`, t.stage.canvasTitle, {
      colours: REPLY_COLOURS,
    });
  // The Render step's picture: what `renderDiagram` returns for the reply,
  // with its own ids, as a host's call would have them.
  const rendered = await renderDiagram(REPLY[lang].mermaid, {
    colors: 'page',
    theme: LINEWEIGHT_THEME,
    transformScene: paint(REPLY_COLOURS),
  });
  if (rendered.status !== 'ok') throw new Error('the reply did not draw');
  const renderedSvg = rendered.svg;
  const replyDoc = documentOf(REPLY[lang].mermaid);

  const kinds = {} as Record<Kind['id'], ShownBuilt>;
  for (const kind of KINDS) {
    const source = kind.source[lang];
    const doc =
      kind.format === 'mermaid'
        ? documentOf(source)
        : JSON.stringify(JSON.parse(source));
    kinds[kind.id] = {
      doc,
      json: pair(doc, PANE_WIDTH.kinds),
      ...(kind.format === 'mermaid'
        ? { mermaid: code(source, 'mermaid') }
        : {}),
      still: await draw(
        doc,
        `home-kind-${kind.id}-${lang}`,
        t.kinds.names[kind.id].name,
        {
          ...(kind.colours ? { colours: kind.colours } : {}),
        }
      ),
    };
  }

  const bring = {} as Record<BringFormat, BringBuilt>;
  for (const format of BRING_FORMATS)
    bring[format] = {
      code: code(ORDER_FLOW[format], BRING_LANG[format]),
      still: await draw(
        await readOrderFlow(format),
        `home-bring-${format}-${lang}`,
        t.bring.drawn[format],
        { colours: ORDER_COLOURS }
      ),
    };

  const delivery = {} as Record<Lang, ShownBuilt>;
  for (const shown of ['en', 'ar'] as Lang[]) {
    const doc = documentOf(DELIVERY[shown]);
    delivery[shown] = {
      doc,
      json: pair(doc, PANE_WIDTH.arabic),
      mermaid: code(DELIVERY[shown], 'mermaid'),
      still: await draw(doc, `home-delivery-${shown}-${lang}`, t.rtl.title, {
        colours: DELIVERY_COLOURS,
      }),
    };
  }

  const snippets = {} as Record<SnippetName, CodeLines>;
  for (const [name, [file, l]] of Object.entries(SNIPPET_FILES))
    snippets[name as SnippetName] = code(
      readFileSync(join(SNIPPETS, file), 'utf8').trimEnd(),
      l
    );

  return {
    lang,
    reply: {
      wide: code(replyText(replyFor(lang, false)).trimEnd(), 'reply'),
      narrow: code(replyText(replyFor(lang, true)).trimEnd(), 'reply'),
      still: replySvg,
    },
    render: {
      doc: replyDoc,
      json: pair(replyDoc, PANE_WIDTH.render),
      mermaid: code(REPLY[lang].mermaid, 'mermaid'),
      svg: renderedSvg,
      bytes: new TextEncoder().encode(renderedSvg).length,
      head: code(headOf(renderedSvg), 'xml'),
    },
    view: { still: await correctedStill('view') },
    edit: { still: await correctedStill('edit') },
    files: { still: await correctedStill('files') },
    themes: {
      still: await draw(
        checkoutDoc(lang),
        `home-theme-${lang}`,
        t.themes.names.lineweight
      ),
    },
    kinds,
    bring,
    rtl: delivery,
    flow: {
      still: await draw(
        sampleFlow(t, lang),
        `home-flow-${lang}`,
        t.flow.canvas,
        {
          shapes: stepShapes(rtl),
        }
      ),
    },
    snippets,
  };
}
