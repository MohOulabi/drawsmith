/*
 * `@drawsmith/icons`: icons for Drawsmith diagrams, as plain data.
 *
 *   import { createIconSet, databaseIcon, serverIcon } from '@drawsmith/icons';
 *   const icons = createIconSet([serverIcon, databaseIcon]);
 *   measure(doc, { shapes, measurer, icons });   // or <Diagram icons={icons} />
 *
 * Each built-in icon is its own export, so a page bundles only the icons it
 * imports. Every built-in at once is `@drawsmith/icons/all`; a host's own
 * SVG files are `@drawsmith/icons/svg`, its Iconify icons are
 * `@drawsmith/icons/iconify`, and cloud provider icons the user downloads
 * are `@drawsmith/icons/cloud`.
 */
export { MERMAID_ICON_ALIASES } from './aliases';
export * from './glyphs';
export { createIconSet, type IconSetOptions } from './set';
export type {
  BuiltinIcon,
  HostIconSet,
  IconGlyph,
  IconLibraryName,
  IconPath,
  IconSet,
} from './types';
