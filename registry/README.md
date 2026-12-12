# Lineweight

Lineweight is Drawsmith's design system and its ready-made diagram editor, kept as a [shadcn](https://ui.shadcn.com) registry: the tokens, the primitives (buttons, menus, dialogs, fields), the icons, and the complete editor built from them. It is not an npm package. You copy what you want into your own project with the shadcn command line and own that code from then on, as with any shadcn component. Like the packages, it is a beta before version 1.

The editor holds a document bar, a tool rail with the shape palette, an inspector, an element list, a history list, a context menu, a minimap, a zoom control, a command palette, a keyboard shortcuts panel, pages, templates, and import and export dialogs. Each part is usable alone, restyled through its `data-slot` and `data-*` attributes, or replaced.

## Adding the editor to your app

The registry is served beside the Drawsmith docs, one JSON file per item under `/r`. In a TypeScript project set up for shadcn with Tailwind 4, on either of shadcn's bases, Radix or Base UI:

```sh
npx shadcn@latest add https://<where-it-is-served>/r/lineweight.json     # the tokens, first
npx shadcn@latest add https://<where-it-is-served>/r/whole-editor.json   # the complete editor
```

An item brings the items it needs and names the packages it imports, so adding `whole-editor` brings every part of the editor, the primitives they are drawn with, `radix-ui`, `cmdk`, `@drawsmith/core` and `@drawsmith/react`. Your page imports the engine's stylesheets and then, after Tailwind, the system's own:

```css
@import '@drawsmith/core/theme.css';
@import '@drawsmith/core/fonts.css';
@import '../components/lineweight/lineweight.css';
```

<!-- check: declare const doc: import('@drawsmith/core').DiagramDoc; declare function save(doc: import('@drawsmith/core').DiagramDoc): void; -->
```tsx
import { Editor } from '@/components/lineweight/editor/editor';

export function App() {
  return (
    <div style={{ height: 600 }}>
      <Editor defaultDoc={doc} onChange={save} />
    </div>
  );
}
```

### Where the files land

Every file lands under one folder of its own, `components/lineweight/` (in `src/` for a project that keeps its code there): the primitives in `ui/`, the icons in `icons/`, the editor in `editor/`, the workflow parts in `workflow/`, `cn` and the other helpers in `lib/`, and the stylesheet at its top. No item is named as one of shadcn's own (the primitives are `lw-button`, `lw-dialog` and so on), and no file lands where a stock shadcn project keeps its own, so adding the editor to a project that has every stock component overwrites nothing and asks nothing about it: the host's `components/ui/button.tsx` and `lib/utils.ts` stay its own. The host imports the editor from `@/components/lineweight/editor/editor`.

Each file is delivered as `registry:file`, which the shadcn command writes as it is given: it applies none of the rewrites it makes to its own components for a project's base (Base UI's `render` in place of Radix's `asChild`, menu colours, an icon library). The files import each other relative to where they land, so they need no alias, and they bring `radix-ui` as their own dependency, whatever the host's own components are built on.

### What the stylesheet styles

`lineweight.css` sets its values (`--lw-*`) for the page, which changes nothing there. The system's look is drawn inside an element with the class `lineweight`, which `EditorShell` puts on its own root: inside it, and only there, the variables a stock shadcn component reads (`--background`, `--primary`, `--radius` and the rest), Tailwind's radius and font variables and the engine's `--drawsmith-*` colours take the system's values, and borders, the focus ring, selection and code take its look. The rest of the page keeps the host's own look, and the host's own `Button` looks as before. To give a whole page the system's look, put the class on its root element: `<html className="lineweight">`.

## The parts

| Item | What it is |
| --- | --- |
| `lineweight` | The tokens (`--lw-*`) for the light mode Galley and the dark mode Lampblack, wired into Tailwind, and, inside a `lineweight` element, into the variables shadcn's components read and the engine's `--drawsmith-*` colours. |
| `lw-utils`, `lineweight-theme`, `arabic-count` | `cn`, `LINEWEIGHT_THEME`, the engine theme with the system's sizes, line weights and corners, and a counted noun in Arabic in the form its number takes. |
| `icons` | The icon set, one module per icon. |
| `lw-alert`, `lw-breadcrumb`, `lw-button`, `lw-collapsible`, `lw-command`, `lw-context-menu`, `lw-dialog`, `lw-direction`, `lw-dropdown-menu`, `lw-input`, `lw-kbd`, `lw-label`, `lw-menu-styles`, `lw-popover`, `lw-portal-container`, `lw-radio-group`, `lw-scroll-area`, `lw-select`, `lw-separator`, `lw-slider`, `lw-table`, `lw-tabs`, `lw-toggle-group`, `lw-toggle`, `lw-toolbar`, `lw-tooltip` | The primitives, started from shadcn's own and redrawn, in `components/lineweight/ui/`. |
| `swatch-picker` | The pigment swatches, as a radio group, the pigments' order and names, and each swatch painted from the theme in force (`SwatchThemeContext`, which the editor shell fills with its own theme), in the mode shown. |
| `colour`, `colour-picker` | Hex read as a document keeps it and the hue, saturation and value sums. `ColourPicker`, any colour by area, hue track, hex field and the browser's eye dropper. |
| `editor-labels`, `editor-engine-labels-ar` | The editor interface's words in English and Arabic, and the engine's words in Arabic. |
| `editor-parts` | What the editor's parts share: `BarButton`, `ShapePreview`, `HeadGlyph`, the inspector's fields, the arrange calls, `FindHostContext`, through which a list offers the shell its find field, and `FloatingHostContext`, through which what floats over the canvas is reached by one key. |
| `editor-toolbar` | `EditorToolbar`, the document bar. |
| `tool-rail` | `ToolRail`, `RailItem`: the tools, the shape palette and the node that is its icon. |
| `zoom-control` | `ZoomControl`. |
| `writing-bar` | The count of what text arriving into the editor has added so far, and a Stop button. |
| `text-bar` | A small bar of text looks (bold, italic, underline, a colour, a link) over an open text field. |
| `editor-context-menu` | `EditorContextMenu`, the menu the canvas asks for. |
| `node-picker` | `NodePicker`, what to make where a new line is dropped on empty canvas. |
| `selection-bar` | `SelectionBar`, a small bar of actions floating above the selection, off in the shell until its `selectionBar` prop turns it on. |
| `editor-hover-card` | `HoverCard`, a card beside the element under the pointer or reached by the keyboard, off in the shell until its `hoverCard` prop turns it on. |
| `command-palette` | `CommandPalette`. |
| `shortcuts-dialog` | The keyboard shortcuts in force, grouped and named in the editor's words, with a filter. The shell opens it with ? and from the command palette, and leaves it out given `shortcuts={false}`. |
| `drawio-bindings` | draw.io's keys for what both editors do, off until you add them to the editor's bindings. |
| `inspector` | `Inspector`, `InspectorSections`, `ChoiceField`, and `ColourField`: one colour as a row that opens the pigments, the document's own colours and the picker. Under the colours is how opaque the selection is drawn, a slider with its percent beside it: a drag or a run of arrow keys is one undo step, and 100 leaves nothing in the document. Under it is the shadow a node or frame casts (`data-field="shadow"`), None or one of the theme's shadows, offered only where every selected shape draws a fill. It offers a setting only where every selected shape draws it (`useDraws`, from `shapeDraws`): no icon, outline, fill or corner for a text element, and under the icon field the icon's size, colour and place while the nodes have one. |
| `icon-picker` | `IconPicker`, `IconGrid`, `IconPicture`: a node's icon from the sets given to the editor, as a grid with a search that keeps only what is in sight in the page, or an icon of one's own from SVG code, an SVG file or a name, kept in the document. |
| `element-list` | `ElementList`, every element as a tree, with a find field at its head. |
| `history-list` | `HistoryList`, every step by name. |
| `minimap` | `Minimap`. |
| `export-dialog`, `import-dialog` | `ExportDialog`, with its picture choices (whole diagram or selection, background, colours, size, live states), a preview of the file itself and its size. `ImportDialog`. |
| `template-dialog`, `default-templates` | `TemplateDialog`, a grid of starting points, each with its name, a line of what it is for and a still picture drawn from its own document, used on an empty canvas or put in place of the diagram or beside it, and `EmptyCanvas`, the card an empty canvas shows. `DEFAULT_TEMPLATES` and `DEFAULT_TEMPLATES_AR`, thirteen small templates in English and Arabic. |
| `editor` | `EditorShell`: the editor's frame, with a slot for each region, and, given a file of pages, `PageStrip`, its tabs under the canvas, loaded only then. |
| `whole-editor` | `Editor`: the shell with every part in place, drawing with the built-in icons of `@drawsmith/icons` unless given `icons` of the host's own, or `null` for none, and offering the default templates unless given `templates` of the host's own, or `null` for none. |
| `step-card`, `step-inspector`, `next-step`, `run-panel`, `workflow-labels-ar` | Parts for a workflow builder on `@drawsmith/workflow`: a step drawn as a card, a step's settings in the inspector, a button that adds the next step, a run with its log, and the step types' words in Arabic. |

## Pages

`EditorShell` and `Editor` take a file of pages as they take a document: `file` with `onFileChange`, or `defaultFile` alone, in place of `doc` and `defaultDoc`. A file is what `coerceFile` from `@drawsmith/core/file` reads, so a plain document given there opens as a file of one page. Each page keeps a store of its own, made when the page is first shown, so undo, the selection and the camera stay with their page. `onFileChange` is called once at the end of each step, never during a drag, with the file `setPageDoc` makes. The strip under the canvas shows, adds, renames in place (F2 or a double click), duplicates, moves (Alt with Shift and an arrow, or a drag) and deletes pages, a deleted page leaving a line with Undo, and never fewer than one page. A node whose `link` is `#page=<id>` shows that page when pressed in a read-only editor, from its hover card, and from the inspector, whose link field offers the file's pages by name. `#page=<id>&element=<id>` also selects that element and centres it. The import dialog opens every page of a draw.io file or of a Drawsmith file, or adds them, and adds any other diagram as a page of its own. The export dialog writes this page or every page in any format whose exporter says `pages: 'every'` (JSON and draw.io). A shell given no file loads none of this: the strip and the file helpers are one chunk loaded on demand. `usePages()` gives a part inside the editor the file and the actions, or null without a file.

## Parts that float over the canvas

`SelectionBar` and `HoverCard` sit by what is drawn and follow the view, through `useAnchor` from `@drawsmith/react/edit`. The shell draws neither until asked: `selectionBar` and `hoverCard` take `true` for the registry's part or an element of the host's own. Both are drawn into the shell's portal, so they keep its theme and direction. Neither is a stop on Tab's way through the editor: Alt+F10 (the `focusFloating` host action, bound by the shell while either is on) moves focus from the canvas to the bar, then the card, then back. Arrow keys move along the bar, and Escape goes back to the canvas. `SelectionBar` takes `actions(subject, defaults)` to add to its buttons or replace them. `HoverCard` takes `render(card)` for what the card shows. "Floating parts" in the docs shows how to place a part of your own.

## Exporters

The export dialog offers the editor's exporters (Drawsmith JSON, Mermaid, draw.io and SVG) and any a host gives through `exporters`, as a list or a function of the defaults. `pngExporter` from `@drawsmith/export/browser` and `pdfExporter` from `@drawsmith/export/pdf` are two. `useExport` from `@drawsmith/react/edit` makes the same exports for a panel of your own. An `Exporter` has an `id`, a `label`, an `extension`, a media `type`, the picture `options` it takes, `inputs` of its own, and `create(context)`, which returns the text or the file, or both with `warnings`. Its context holds the document (or the selection's part of it), the picture the dialog drew, the choices made, the host's `shapes` and the values of its own `inputs`. An input is a record with a `type` (`choice` today: an `id`, a `label`, the `choices` and where it starts), drawn as a row after the picture's, side by side for up to four choices and as a list for more, and what a person chooses is kept per exporter for the editor's life. Mermaid declares one, `type`, the diagram type to write, which starts at the type the writer would choose. `inputsFor(exporter, context, chosen)` gives the values as `create` gets them.

An exporter says how much of a diagram it keeps with `grade`:

- `whole` (the default): everything is kept, as Drawsmith JSON keeps the document and a picture all that is drawn.
- `nearest`: the format has a fixed vocabulary and writes the nearest thing it has, as Mermaid and draw.io do. The dialog lists its `warnings` under what the format will not keep, before the download. The editor's Mermaid writes a host's shape as the stand-in its definition names and lists, in the dialog's words, at most one line for each kind of loss over all the host's shapes together (`mermaidLosses`): how many nodes are drawn as plain shapes, naming which shapes become which built-in while there are no more than three built-ins and six shapes ("6 nodes are drawn as plain shapes: Trigger and End as Stadium, Condition as Diamond, Action and Wait as Rectangle."), then how many lose their settings, their connection points, and, in a type with no classes, their shape's name. A line appears only when something is lost. The writer's other warnings follow.
- `own`: a format of the host's own, such as that of the engine that runs a workflow. Its warnings are listed as a `nearest` exporter's are.

## Restyling a part without copying it again

A host that has copied a part can change anything in it. One that only wants to restyle or extend a part can do it from outside:

- Every exported component takes `className`, merged after its own classes with `cn`, so a host's class wins.
- Every part and sub-part has a stable `data-slot`, as shadcn's own components do, and each state it has is a `data-*` attribute, so a host's stylesheet, or a Tailwind variant such as `data-[state=open]:` or `data-[selected]:`, reaches it without editing the part. A state written alone (`data-selected`) is present while it holds and absent otherwise. One written with values (`data-state` `open` or `closed`) always has one of them. Where several of one kind share a slot, an attribute says which (`data-action`, `data-command`, `data-tool`, `data-shape`, `data-field`).
- Where a part draws rows, a host draws them: `ElementList` takes `renderRow(item, state)` and `rowClassName`, `HistoryList` takes `renderRow(row, state)` and `rowClassName`, `ToolRail` takes `renderShape(shape, state)` for the shapes in the rail and in the list under "More shapes", and `EditorContextMenu` takes `extraRows(request)` for rows of the host's own after its own (or `children(request)` for all of them). A kind of the app's own (`defineKind`, given in `kinds`) adds its own rows with no code in the parts: its `menu` rows lead the context menu for its things, its `panel` fields are one inspector section (`data-section="kind"`, each field with its `data-field`), and its `nodes` follow the shapes in the rail (`data-kind-node`), all worded by the kind's `label` and `words` and, in another language, by `labels.kinds`.
- Every region of `EditorShell` and `Editor` can be replaced by an element or left out with `false`.
- `EditorShell` and `Editor` take `extensions` as `EditorRoot` does, and behaviours some hosts will not want are off until given there: `extensions={[connectedCopy]}` (from `@drawsmith/react/edit`, kept as one array) makes a click on a connection point add a connected copy of the node. The workflow example and the gallery's editor page pass it. A line dropped on empty canvas asks the shell's `nodePicker`, and a double click on empty canvas places what `placeOnDoubleClick` says, centred there with its text field open as one undo step: `true` (the default) the shape last added, text placed with the text tool included. `'text'` always a text element. A function from the request to a node, or nothing to place nothing that time. `false` nothing. The rail's text tool is dragged in as its shapes are: a drag onto the canvas places a text element with its field open, and a click arms the tool.
- `EditorShell` and `Editor` take what a person may do as `EditorRoot` does (`abilities`, `readOnly`, `canConnect`). Every part follows it: a control built on a command turns off by itself, the inspector's fields, the rail's shapes and connect tools, the element list's buttons, renaming and moving rows, the history list's steps and import turn off with the switch that governs them, and with `readOnly` nothing in the editor changes the diagram: the context menu then offers only select all and fit on empty canvas, and copy, select connected, select all connected and zoom to selection on anything drawn, with select contents on a group or frame.

### Slots and states

The parts as the complete editor draws them. Slots marked as the primitive's are set by the primitive the part is drawn with. Their states marked (Radix) or (cmdk) are set by that library. `scripts/registry-slots.test.ts` and the editor page's check (`bun run --cwd gallery check`, the block "every documented slot and state") fail when a part loses a slot or a state listed here.

| Part | `data-slot` | States | Says which |
| --- | --- | --- | --- |
| `EditorShell` | `editor` | | `dir`, `data-theme` |
| `EditorShell` | `editor-frame` | `data-narrow` | |
| `EditorShell` | `editor-region` | `data-state=open\|closed` (lists, panels), `data-over` | `data-editor-region`: `toolbar`, `rail`, `lists`, `canvas`, `panels`, `pages` (given a file) |
| `EditorShell` | `editor-corner` | | `data-corner`: `zoom`, `minimap` |
| `PageStrip` (an editor given a file) | `page-strip` | | |
| `PageStrip` | `page-tabs` | | |
| `PageStrip` | `page-tab` | `data-state=active\|inactive` | `data-page` |
| `PageStrip` | `page-name-field` | | |
| `PageStrip` | `page-landing` | | |
| `PageStrip` | `page-actions` | | |
| `PageStrip` | `page-deleted` | | |
| `PageStrip` | `page-said` | | |
| `EditorShell` | `editor-text-view` | | |
| `EditorShell` | `editor-portal` | | |
| `BarButton` (every button in the bars, the rail and the zoom control), `RailItem` | `bar-button` | `data-state=on\|off` (a tool or toggle), `data-state=open\|closed` (a column's toggle, or a button that opens a popover or menu: Radix), `data-disabled`, `data-armed` (a shape in the rail) | `data-action`, `data-command`, `data-tool`, `data-shape`, `data-toggle`, `data-kind-node` (a node a kind of the app's own offers) |
| `EditorToolbar` | `document-bar` | `data-folded` (its words do not fit) | |
| `EditorToolbar` | `document-file` | | |
| `EditorToolbar` | `document-name` | | |
| `EditorToolbar` | `document-state` | | |
| `EditorToolbar` | `document-group` | | `data-group`: `history`, `arrange` |
| `EditorToolbar` | `document-action` | | |
| `ToolRail` | `tool-rail` | | |
| `ToolRail` | `tool-rail-shapes` | | |
| `ToolRail` | `tool-rail-end` | | |
| `ToolRail`, More shapes | `shape-search` | | |
| `ToolRail`, More shapes | `shape-list` | | |
| `ToolRail`, More shapes | `shape-group` | | `data-group` |
| `ToolRail`, More shapes | `shape-option` | `data-active`, `data-armed` | `data-shape` |
| `ToolRail`, More shapes | `shape-empty` | | |
| `ShapePreview` | `shape-preview` | | |
| `HeadGlyph` (the arrowheads in the inspector) | `head-glyph` | | |
| `ZoomControl` | `zoom-control` | | |
| `ZoomControl` | `zoom-readout` | `data-state=open\|closed` (Radix) | |
| `EditorContextMenu` (the primitive's) | `context-menu-content` | `data-state=open` (Radix) | `data-subject`: `canvas`, `edge`, `many` |
| `EditorContextMenu` (the primitive's) | `context-menu-item` | `data-disabled` (Radix), `data-highlighted` (Radix) | `data-action`, `data-command` |
| `EditorContextMenu` (the primitive's) | `context-menu-sub-trigger` | `data-state=open\|closed` (Radix) | `data-action` |
| `EditorContextMenu` (the primitive's) | `context-menu-radio-item` | `data-state=checked\|unchecked` (Radix) | `data-pigment` |
| `NodePicker` (the primitive's popover) | `node-picker` | `data-state=open` (Radix) | |
| `NodePicker` | `node-picker-option` | | `data-choice` |
| `SelectionBar` | `selection-bar-anchor` | | |
| `SelectionBar` | `selection-bar` | | `data-subject`: `node`, `edge`, `many` |
| `HoverCard` | `hover-card-anchor` | | |
| `HoverCard` | `hover-card` | | `data-kind`: `node`, `edge`, `group`. `data-id` |
| `HoverCard` | `hover-card-kind` | | |
| `HoverCard` | `hover-card-name` | | |
| `HoverCard` | `hover-card-link` | | |
| `CommandPalette` (the primitive's) | `command` | | |
| `CommandPalette` (the primitive's) | `command-input` | | |
| `CommandPalette` (the primitive's) | `command-group` | | |
| `CommandPalette` (the primitive's) | `command-item` | `data-selected=true\|false` (cmdk), `data-disabled=true\|false` (cmdk) | `data-id` |
| `CommandPalette` (the primitive's) | `command-empty` | | |
| `Inspector` | `inspector` | `data-empty`, `data-multiple` | |
| `Inspector` | `inspector-heading` | | |
| `Inspector` | `inspector-title` | | |
| `Inspector`, `GroupSection` | `inspector-section` | `data-kind=frame\|group` (the section of one group or frame) | `data-section` |
| `Inspector`, `TextField`, `NumberField`, `ChoiceField` | `inspector-field` | `data-mixed`, `data-refused` (text it will not set) | `data-field` |
| `FieldProblem` | `field-problem` | | |
| `Inspector` | `shape-picker` | | |
| `Inspector` | `group-or-frame` | | |
| `ColourField` (each colour in the inspector) | `colour-trigger` | `data-state=open\|closed` (Radix) | |
| `ColourField` | `colour-chip` | | |
| `ColourField` | `colour-name` | | |
| `ColourField` (the primitive's) | `popover-content` | `data-state=open` (Radix) | `data-colour-field`: `color`, `fill`, `textColor`, `background` |
| `ColourField` | `colour-swatches` | | |
| `ColourField` | `colour-swatch` | `data-state=checked\|unchecked` (Radix) | `data-colour`: `default`, a pigment's palette key, or a hex colour |
| `ColourField` | `colour-used` | | |
| `IconField` (the icon in the inspector) | `icon-trigger` | `data-state=open\|closed` (Radix) | |
| `IconField` | `icon-field-name` | | |
| `IconField` (while the nodes have an icon) | `icon-settings` | | |
| `IconPicker` | `icon-picker` | | |
| `IconPicker` | `icon-search` | | |
| `IconPicker` | `icon-sets` | | |
| `IconPicker` | `icon-set` | `data-state=checked\|unchecked` (Radix) | `data-set`: `set-<n>` for the nth set given, or `custom` |
| `IconPicker` | `icon-set-count` | | |
| `IconGrid` | `icon-grid` | | |
| `IconGrid` | `icon-option` | `data-active` (the icon the keys are on) | `data-icon`: the icon's name |
| `IconPicture` | `icon-picture` | | |
| `IconPicker` | `icon-empty` | | |
| `IconPicker` | `icon-name` | | |
| `IconPicker` | `icon-custom` | | |
| `IconPicker` | `icon-source` | | |
| `IconPicker` | `icon-problem` | | |
| `IconPicker` | `icon-file` | | |
| `IconPicker` | `icon-preview` | `data-empty` | |
| `IconPicker` | `icon-keep-colours` | | |
| `ColourPicker` | `colour-picker` | | |
| `ColourPicker` | `colour-area` | | |
| `ColourPicker` | `colour-area-thumb` | | |
| `ColourPicker` | `colour-hue` | | |
| `ColourPicker` | `colour-hue-track` | | |
| `ColourPicker` | `colour-hue-thumb` | | |
| `ColourPicker` | `colour-hex` | | |
| `ElementList` | `element-list` | | |
| `ElementList` | `element-count` | | |
| `ElementList` | `element-search` | | |
| `ElementList` | `element-search-count` | | |
| `ElementList` | `element-tree` | | |
| `ElementList` | `element-row` | `data-state=open\|closed` (a frame or group), `data-selected`, `data-active`, `data-hidden`, `data-locked`, `data-backdrop`, `data-renaming`, `data-match` (what is typed in the find field is in its words) | `data-id`, `data-kind` |
| `ElementList` | `element-disclosure` | | |
| `ElementList` | `element-picture` | | |
| `ElementList` | `element-name` | | |
| `ElementList`, what a find matched | `element-match` | | |
| `ElementList`, the words that matched after a name they are not in | `element-match-text` | | |
| `ElementList` | `element-toggle` | `data-state=on\|off`, `data-through` (the lock toggle of an element held still by a locked group round it, whose `title` names that group) | `data-toggle`: `hidden`, `locked` |
| `ElementList` | `rename` | | |
| `ElementList` | `element-section` | | |
| `ElementList` | `drop-line` | | |
| `ElementList` | `element-empty` | | |
| `ElementList` | `element-no-match` | | |
| `HistoryList` | `history-list` | | |
| `HistoryList` | `history-rows` | | |
| `HistoryList` | `history-row` | `data-current`, `data-undone`, `data-active` | `data-history`, `data-step` |
| `HistoryList` | `history-title` | | |
| `HistoryList` | `history-note` | | |
| `HistoryList` | `history-dropped` | | |
| `Minimap` | `minimap` | `data-state=open\|closed` | |
| `Minimap` | `minimap-view` | | |
| `Minimap` | `minimap-frame` | | |
| `Minimap` | `minimap-toggle` | | `data-action`: `show-minimap`, `hide-minimap` |
| `ExportDialog`, `ImportDialog`, `CommandPalette` (the primitive's) | `dialog-content` | `data-state=open` (Radix) | `data-dialog`: `export`, `import` |
| `ExportDialog` | `export-body` | `data-busy` | |
| `ExportDialog` | `export-format` | | |
| `ExportDialog` | `export-scope` | | |
| `ExportDialog` | `export-scope-note` | | |
| `ExportDialog` | `export-option` | | `data-option`: `scope`, `background`, `colors`, `scale`, `marks` |
| `ExportDialog` | `export-input` | | `data-input`: the id of an input the chosen exporter declares (`type` for Mermaid). `data-value` on one drawn as a list |
| `ExportDialog` | `export-preview` | `data-clear` (the ground left out) | |
| `ExportDialog` | `export-preview-image` | | |
| `ExportDialog` | `export-facts` | | |
| `ExportDialog` | `export-limit` | | |
| `ExportDialog` | `export-name` | | |
| `ExportDialog` | `export-text` | | |
| `ExportDialog` | `export-warnings` | | |
| `ImportDialog` | `import-drop` | `data-dragging` | |
| `ImportDialog` | `import-text` | | |
| `ImportDialog` | `import-file` | | |
| `ImportDialog` | `import-said` | `data-refused` | |
| `ImportDialog` | `import-summary` | | |
| `ImportDialog` | `import-fonts` | | |
| `ImportDialog` | `import-warnings` | | |
| `TemplateDialog` | `template-grid` | | |
| `TemplateDialog` | `template` | `data-state=checked\|unchecked` (Radix) | `data-id`: the template's id |
| `TemplateDialog` | `template-picture` | `data-state=loading\|ready`, `data-warnings` (how many warnings drawing it gave, a template that could not be drawn counting one) | |
| `TemplateDialog` | `template-name` | | |
| `TemplateDialog` | `template-about` | | |
| `EmptyCanvas` | `empty-canvas` | | |

The colour picker's eye dropper (`colour-dropper`) is drawn only in a browser that has one (`EyeDropper`), so it is left out of the table the page checks hold.

What a copied part can rely on from the packages it uses, and what this table promises, is in [COMPATIBILITY.md](https://github.com/MohOulabi/drawsmith/blob/main/COMPATIBILITY.md).

## Docs

The Drawsmith docs have guides, "Add the ready-made editor to your app", "Restyle the editor", "Replace or remove the editor's panels", "Add export formats to the editor" and "Give the editor pages", and a reference page for every part.
