/*
 * What an editor's export dialog gives an exporter and takes from it,
 * restated from the design system's dialog under the same names, so the
 * dialog can be given this package's exporters without this package
 * knowing React (a test in the gallery holds the two equal). Types only.
 */
import type {
  DiagramDoc,
  Geometry,
  Id,
  ShapeDefinition,
} from '@drawsmith/core';
import type { DiagramFile } from '@drawsmith/core/file';
import type { FontSet } from '@drawsmith/core/font-set';
import type { Scene } from '@drawsmith/core/svg';
import type { Theme } from '@drawsmith/core/theme';

/** What an exporter reads from an export: the context an editor's export
 *  dialog gives its exporters, restated from the registry's
 *  `ExportContext` (a test holds the two equal), so the dialog can be given
 *  the exporter without this package knowing React. */
export interface ExportContext {
  readonly doc: DiagramDoc;
  readonly session: {
    getScene(): Scene | null;
    getGeometry(): Geometry | null;
    /** The theme the canvas draws with, when it was given one. */
    readonly theme?: Theme | undefined;
    /** The font set the canvas measures and draws with, if any. */
    readonly fontSet?: FontSet | undefined;
    readonly store: {
      getState(): { readonly selection: readonly Id[] };
    };
  } | null;
  /** The picture to draw, as the dialog chose it: the whole diagram or
   *  the selection with its margin, with the canvas's live states drawn
   *  in or not; null when there is nothing to draw. */
  readonly scene: Scene | null;
  /** The colours to draw in. */
  readonly colorMode: 'light' | 'dark';
  /** True keeps the diagram's ground, false leaves it out. */
  readonly background: boolean;
  /** Pixels per diagram unit. */
  readonly scale: number;
  /** The host's own shapes, as the editor draws with them; absent when
   *  there are none. A picture draws them as the scene does already. */
  readonly shapes?: readonly ShapeDefinition[] | undefined;
  /** The values of the inputs an exporter declares itself, by id. The PNG
   *  exporter declares none and reads none; the PDF exporter reads its
   *  page. */
  readonly inputs: Readonly<Record<string, string | number | boolean>>;
  /** The file of pages the document is a page of, given only to an
   *  exporter whose `pages` is `every`, and only when the whole diagram
   *  is exported; absent when the editor shows one document. Such an
   *  exporter writes every page of it, each drawn from its document. */
  readonly file?: DiagramFile | undefined;
}

/** What of a file of pages an exporter writes: `every` page, from the
 *  context's `file`. An exporter that leaves it out writes the page
 *  shown. */
export type ExportPages = 'every';

/** The choices of an export dialog a picture exporter takes:
 *  `background`, `colors`, `scale` and `marks` (the canvas's live states),
 *  as the registry's `ExportOption`. */
export type ExportOption = 'background' | 'colors' | 'scale' | 'marks';

/** How much of a diagram a format keeps, as the registry's `ExportGrade`
 *  says: `whole` (everything, as a picture keeps all that is drawn),
 *  `nearest` (the nearest a fixed vocabulary has, with what it loses
 *  listed) or `own` (a format of the host's own). */
export type ExportGrade = 'whole' | 'nearest' | 'own';

/** One value a choice input offers, and the words it is shown as, as the
 *  registry's `ExportChoiceOption`. */
export interface ExportChoiceOption {
  readonly value: string;
  readonly label: string;
}

/** An input of an exporter's own that is one of a few named values, as
 *  the registry's `ExportChoiceInput`; the dialog draws it as a row and
 *  gives its value in `ExportContext.inputs`. */
export interface ExportChoiceInput {
  readonly type: 'choice';
  readonly id: string;
  readonly label: string;
  readonly choices: readonly ExportChoiceOption[];
  readonly initial?:
    | string
    | ((context: ExportContext) => string | Promise<string>);
}
