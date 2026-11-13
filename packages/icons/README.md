# @drawsmith/icons

Icons for Drawsmith diagrams, as plain data: no React, no DOM, no runtime dependency on any icon library. Pass a set to the engine (`measure(doc, { ..., icons })`) or to `<Diagram icons={...} />`, and every node whose `icon` the set has draws it: above the label in a box, or as the whole node for shape `icon`.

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

The drawings come from [Lucide](https://lucide.dev) (ISC) and, for `actor` and `certificate`, [Phosphor](https://phosphoricons.com) (MIT, regular weight). Each icon says which in `library` and `original`; `THIRD-PARTY-NOTICES.md` holds both licences. They are generated into `src/glyphs` by `bun run generate` from the libraries, which are dev dependencies only.

## Your own icons, from Iconify JSON

```ts
import { combineIconSets } from '@drawsmith/icons';
import { builtinIconSet } from '@drawsmith/icons/all';
import { iconifySet } from '@drawsmith/icons/iconify';
import tabler from '@iconify-json/tabler/icons.json';

const icons = combineIconSets(iconifySet(tabler), builtinIconSet);   // `tabler:server`
```

A set must state its licence (`info.license.spdx`), and the licence must be on the allowed list: MIT, ISC, Apache-2.0, CC0-1.0, OFL-1.1, BSD-2-Clause, BSD-3-Clause and Unlicense by default. Anything else (GPL, CC-BY-SA, non-commercial sets, a set with no licence) throws an `IconLicenseError` saying why. Pass `licenses` to allow more once you have checked the terms; CC-BY-4.0 needs visible credit, so it is never allowed by default.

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

Names come from the file names with the providers' decorations removed (`cloudIconName` shows how); where an icon comes in several sizes, the largest is used. Icons keep their own colours, since Azure's terms forbid recolouring. Keep the files and the resulting diagrams within the provider's terms.

## Safety

Host icons are reduced to path data before anything is drawn. Scripts, event handlers, links, references outside the file, embedded images and documents, and text are refused (`set.explain(name)` says why an icon is not drawn); clips, masks and filters are dropped. The engine reads every glyph again and writes its own path data, so nothing from an icon file reaches a page as it was written.
