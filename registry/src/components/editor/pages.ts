'use client';

import type { DiagramDoc } from '@drawsmith/core';
import type { DiagramFile, DiagramPage } from '@drawsmith/core/file';
import * as React from 'react';

/**
 * What the editor's parts read of the pages of a file, when the shell was
 * given one (`EditorShell`'s `file` or `defaultFile`). Without one there
 * is none, and every part behaves as it does for a single document. The
 * code that keeps the pages is loaded only when a file is given, so this
 * holds the pages and the calls that change them, never the helpers of
 * `@drawsmith/core/file` themselves.
 */
export interface EditorPages {
  /** The file as it stands, the current page's latest document in it. */
  readonly file: DiagramFile;
  /** The id of the page shown. */
  readonly current: string;
  /** Whether the file was read from a plain document and still has one
   *  page, so a save in our own format writes a document again. */
  readonly plainDocument: boolean;
  /** The name a page is shown by: its own, else "Page n". */
  nameOf(page: DiagramPage): string;
  /** Shows a page, and with `element` selects that element and centres
   *  it. A page the file does not have changes nothing. */
  show(id: string, element?: string): void;
  /** Follows a link when it names a page of this file (`#page=<id>`,
   *  with `&element=<id>` after it to select one there). False for any
   *  other link, which is left to the caller. */
  follow(href: string): boolean;
  /** The page of this file a link names, if it names one. */
  linkedPage(href: string): DiagramPage | undefined;
  /** The link to a page: `#page=<id>`. */
  linkTo(id: string): string;
  /** Adds a page holding `doc` after the current one and shows it. */
  addPage(doc?: DiagramDoc, name?: string): void;
  /** Adds the pages of another file after the current one, each under a
   *  fresh id where its own is taken, and shows the first. */
  addPages(pages: readonly DiagramPage[]): void;
  /** Replaces every page with those of `file`, each with a history of its
   *  own, and shows the first. */
  openFile(file: DiagramFile): void;
  /** Reads any JSON as a file, as `coerceFile` does. */
  readFile(value: unknown): DiagramFile;
}

/** The pages of the shell's file; null for a shell given a document. */
export const PagesContext: React.Context<EditorPages | null> =
  React.createContext<EditorPages | null>(null);

/** The pages of the shell's file, or null when it edits one document. */
export function usePages(): EditorPages | null {
  return React.useContext(PagesContext);
}

/** What the shell's frame draws for a file: the page strip, what runs
 *  inside the editor for the pages, the key its page parts are made
 *  afresh by, and what a click or key on the canvas may follow. */
export interface PagesFrame {
  /** The strip of tabs, under the canvas, whose tabs control the
   *  element `controls` names. */
  strip(controls: string): React.ReactNode;
  /** Parts with no look of their own that need the editor's session. */
  readonly inside: React.ReactNode;
  /** The id of the page shown: the parts that keep state about one
   *  page's document are made afresh when it changes. */
  readonly key: string;
  /** Follows a page link on what a press on the canvas reached, in a
   *  read-only editor. */
  onCanvasClick(event: React.MouseEvent<HTMLElement>): void;
  /** Follows a page link on the one node selected when Enter is pressed
   *  on the canvas of a read-only editor. */
  onCanvasKey(event: React.KeyboardEvent<HTMLElement>): void;
}

/** The frame's share of the pages; null for a shell given a document. */
export const PagesFrameContext: React.Context<PagesFrame | null> =
  React.createContext<PagesFrame | null>(null);
