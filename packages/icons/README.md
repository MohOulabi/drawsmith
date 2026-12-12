# @drawsmith/icons

Icons for Drawsmith diagrams, as plain data, with no React, no DOM and no icon library to install. Give a set to `Diagram`, an editor or `renderDiagram`, and every node whose `icon` the set has draws it, above its label or as the whole node for the shape `icon`. Install it for the sixty built-in icons, or to turn your own SVG files, an Iconify set or the cloud providers' icons into a set.

This is a beta before version 1, so the APIs may still change.

```sh
npm install @drawsmith/icons
```

```tsx
import { builtinIconSet } from '@drawsmith/icons/all';
import { Diagram } from '@drawsmith/react';

const text = `architecture-beta
  service api(server)[API]
  service db(database)[Database]
  api:R --> L:db`;

export function Example() {
  return <Diagram source={text} icons={builtinIconSet} />;
}
```

A node that names an icon no set has is drawn without one, and the drawing's warnings say so with the code `icon-not-drawn`.

## Entries

| Entry | What it holds |
| --- | --- |
| `@drawsmith/icons` | Each built-in icon as an export of its own (`serverIcon`, `databaseIcon` and the rest), and `createIconSet` to make a set of the ones you import |
| `@drawsmith/icons/all` | `builtinIconSet`, every built-in at once, with Mermaid's `architecture-beta` names as aliases |
| `@drawsmith/icons/svg` | `svgIconSet`, a set from your own SVG files |
| `@drawsmith/icons/iconify` | `iconifyIconSet`, a set from Iconify JSON, refused unless its licence is allowed |
| `@drawsmith/icons/cloud` | `cloudIconSet`, a set from the AWS, Azure or Google Cloud files you download |

## Built-in icons

Sixty icons under the names Drawsmith documents use (`server`, `database`, `user`, `cloud`, `firewall` and so on), each its own export, so a page bundles only what it imports:

```ts
import { createIconSet, databaseIcon, serverIcon, userIcon } from '@drawsmith/icons';

const icons = createIconSet([serverIcon, databaseIcon, userIcon]);
```

Every built-in at once, with Mermaid's `architecture-beta` names (`disk`, `internet`) as aliases, is a separate entry, so it is never loaded by accident:

```ts
import { builtinIconSet } from '@drawsmith/icons/all';
```

The drawings come from [Lucide](https://lucide.dev) (ISC) and, for `actor` and `certificate`, [Phosphor](https://phosphoricons.com) (MIT, regular weight). Each icon says which in `library` and `original`. `THIRD-PARTY-NOTICES.md` holds both licences. The package depends on neither library.

A set says what a picker needs: `label` is the name shown for it and `names()` lists its icons in order. `createIconSet` takes a `label` and lists each icon you gave it once. The built-in set is labelled "Built-in" and lists all sixty.

## Your own icons, from SVG files

Give the SVG text of each icon under the name you want, with a prefix for the set:

<!-- check: declare const gateway: string; declare const ledger: string; -->
```ts
import { svgIconSet } from '@drawsmith/icons/svg';

// `gateway` and `ledger` are the text of two SVG files.
const acme = svgIconSet({ gateway, ledger }, { prefix: 'acme', label: 'Acme' });   // `acme:gateway`
```

Each value is a whole `<svg>` file as text. A bundler's raw import, a file read on a server and a string in your code all work. Icons are drawn in the node's icon colour. Pass `glyphColors: 'keep'` to keep the colours the files give. `acme.explain('acme:gateway')` says why an icon is not drawn. To use the set beside the built-in icons, join them with `combineIcons`, shown below.

An icon that is a React component cannot be passed in, because the engine draws path data and never runs a component. Turn it into SVG text once and pass that:

<!-- check: declare function GatewayIcon(): import('react').ReactElement; -->
```tsx
import { svgIconSet } from '@drawsmith/icons/svg';
import { renderToStaticMarkup } from 'react-dom/server';

const drawn = svgIconSet(
  { gateway: renderToStaticMarkup(<GatewayIcon />) },
  { prefix: 'acme' }
);
```

A set is given by the page that draws. An icon that should travel with one diagram instead, such as a logo a person brought into the editor, is kept in the document itself: `icons` on the document holds its path data and a node names it `doc:<id>`, so the diagram draws it anywhere with no set given. The ready-made editor's icon picker reads such an icon with `svgIconSet` and writes it there.

## Your own icons, from Iconify JSON

<!-- check: declare const tabler: import('@drawsmith/icons/iconify').IconifyJson; -->
```ts
import { combineIcons } from '@drawsmith/core/svg';
import { builtinIconSet } from '@drawsmith/icons/all';
import { iconifyIconSet } from '@drawsmith/icons/iconify';

// `tabler` is an Iconify set's JSON, such as `@iconify-json/tabler/icons.json`.

const icons = combineIcons([iconifyIconSet(tabler), builtinIconSet]);   // `tabler:server`
```

A set must state its licence (`info.license.spdx`), and the licence must be on the allowed list: MIT, ISC, Apache-2.0, CC0-1.0, OFL-1.1, BSD-2-Clause, BSD-3-Clause and Unlicense by default. Anything else (GPL, CC-BY-SA, non-commercial sets, a set with no licence) throws an `IconLicenseError` saying why. Pass `licenses` to allow more once you have checked the terms. CC-BY-4.0 needs visible credit, so it is never allowed by default.

## Cloud provider icons

AWS, Azure and Google Cloud let customers draw architecture diagrams with their icons, but not hand them on, so Drawsmith never bundles them. Download the official archive yourself (AWS Architecture Icons, Azure Architecture Icons, Google Cloud icons), unpack it, and pass the SVG files in:

```ts
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { cloudIconSet } from '@drawsmith/icons/cloud';

const dir = 'Architecture-Service-Icons';
const files = readdirSync(dir, { recursive: true })
  .map(String)
  .filter(p => p.endsWith('.svg'))
  .map(p => ({ path: p, svg: readFileSync(join(dir, p), 'utf8') }));
const aws = cloudIconSet(files, { prefix: 'aws' });   // `aws:amazon-simple-storage-service`
```

`cloudIconSet` is `svgIconSet` with the names worked out from the providers' file names and the colours kept. Names come from the file names with the providers' decorations removed (`cloudIconName` shows how). Where an icon comes in several sizes, the largest is used. Icons keep their own colours, since Azure's terms forbid recolouring. Keep the files and the resulting diagrams within the provider's terms.

## Safety

Host icons are reduced to path data before anything is drawn. Scripts, event handlers, links, references outside the file, embedded images and documents, and text are refused (`set.explain(name)` says why an icon is not drawn). Clips, masks and filters are dropped. The engine reads every glyph again and writes its own path data, so nothing from an icon file reaches a page as it was written.

## Docs

The Drawsmith docs have a guide, "Icons on nodes", and a reference page listing every built-in icon.

## Licence

MIT. The built-in drawings come from Lucide (ISC) and Phosphor (MIT), whose licences are in `THIRD-PARTY-NOTICES.md`.
