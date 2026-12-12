# @drawsmith/markdown

A remark plugin and a rehype plugin that draw fenced `mermaid` and `drawsmith` code blocks as inline SVG when a site is built. Writers keep writing Mermaid in Markdown or MDX, and readers get a finished diagram with no script, in the site's own light or dark theme.

This is a beta before version 1, so the options may still change.

````md
```mermaid title="Checkout flow"
flowchart LR
  cart[Cart] --> pay{Pay now?}
  pay -- yes --> card[Card payment]
  pay -- later --> invoice[Send invoice]
```
````

becomes

```html
<figure class="drawsmith">
  <svg role="img" aria-labelledby="drawsmith-…-title drawsmith-…-desc" viewBox="…">
    <title id="drawsmith-…-title">Checkout flow</title>
    <desc id="drawsmith-…-desc">Flowchart, left to right, with 4 steps and 3 connections. …</desc>
    …
  </svg>
</figure>
```

## Install

```sh
npm install @drawsmith/markdown @drawsmith/core
```

## Use

```ts
import { remarkDrawsmith } from '@drawsmith/markdown';
import rehypeStringify from 'rehype-stringify';
import remarkParse from 'remark-parse';
import remarkRehype from 'remark-rehype';
import { unified } from 'unified';

const markdown = '```mermaid\nflowchart LR\n  A --> B\n```';
const html = String(
  await unified().use(remarkParse).use(remarkDrawsmith).use(remarkRehype).use(rehypeStringify).process(markdown)
);
```

- `remarkDrawsmith` replaces the fenced code block in the Markdown tree. The figure travels as HTML on the node, which remark-rehype and MDX turn into elements, so it needs no raw HTML. It is also the package's default export, so a framework that takes plugins by name, such as `@next/mdx`, can be given `'@drawsmith/markdown'`.
- `rehypeDrawsmith` replaces `<pre><code class="language-mermaid">` (or `language-drawsmith`) in the HTML tree. Put it before a syntax highlighter, which would take the block apart.
- Use one of them. If both are in a pipeline, whichever runs second finds nothing left to draw.
- Drawing is asynchronous, so run the pipeline with `process`, not `processSync`.

## What a site must include

With `colors: 'page'`, the default, the SVG holds no colours of its own: every fill and stroke is a CSS variable (`var(--drawsmith-ink)`, `var(--drawsmith-background)`, …). One SVG then serves light and dark, and switches with the rest of the page. For that, the page must load:

1. **`@drawsmith/core/theme.css`**, which defines the variables: light on `:root`, `.light` and `[data-theme="light"]`, dark on `.dark` and `[data-theme="dark"]`, on any ancestor of the diagram. A site that marks dark mode with a `dark` class or a `data-theme` attribute needs nothing more. Without this stylesheet the variables are undefined and the diagrams draw black.
2. **`@drawsmith/core/fonts.css`**, which declares the bundled font, Fustat, and Inter Arabic (Inter with Noto Sans Arabic) for the Greek, Cyrillic and symbols Fustat lacks, each limited by `unicode-range` (SIL Open Font License), from WOFF2 files beside it. Labels were measured with these fonts' metrics when the page was built, so they are the fonts that fit the boxes. Without the stylesheet, the SVG asks for `Fustat, 'Inter Arabic', system-ui, …` in that order: a site that already loads Fustat gets the same widths. Any other font may make labels a little wider or narrower than their boxes. Setting `--drawsmith-font` to the site's own font changes the font drawn but not the font measured, with the same effect.

```css
@import '@drawsmith/core/theme.css';
@import '@drawsmith/core/fonts.css';
```

With `colors: 'light'`, `'dark'` or `'system'`, each SVG carries its own colours and font stack in a `<style>` scoped to its id, and needs neither stylesheet for its colours (the font advice above still holds).

## What it writes

- An inline `<svg>` inside a `<figure class="drawsmith">`, not an `<img>`: only inline SVG follows the page's CSS variables. The classes, attributes and variables inside it that a site's stylesheet may rely on are listed in [COMPATIBILITY.md](https://github.com/MohOulabi/drawsmith/blob/main/COMPATIBILITY.md).
- The SVG is scaled down to fit its column and never up, keeping its proportions (`max-width: 100%; height: auto`).
- Its accessible name is the fence's `title`, else the kind of diagram. Its description is the diagram in words (the steps and connections in reading order).
- Nothing else: no script, no event handlers, no links, no external requests. Its ids come from a hash of the source and options, so they are the same from build to build and different between diagrams. The same diagram twice on a page gets `-2` after the second one's ids.

## Fence options

On the opening line, after the language, in the `key="value"` form other code block plugins use:

| Option | Meaning |
| --- | --- |
| `title="Checkout flow"` | The diagram's accessible name. Quotes may be single or double, or left out for one word. |
| `direction=LR` | The flow direction, in place of the diagram's own: `TB`, `BT`, `LR` or `RL`. |
| `page=details` | For a `drawsmith` block holding a file of pages: the page to draw, by its id or its name (`page="Sign in"`). Without it the first page is drawn. A page the file does not have, or `page=` on a block that holds one diagram, is a block that cannot be drawn, handled as `failure` says. |
| `nodraw` | Leave the block as code, for a page that shows Mermaid source. |

Words the plugin does not know are left alone for other plugins.

## Options

| Option | Default | Meaning |
| --- | --- | --- |
| `colors` | `'page'` | `'page'`: colours as CSS variables from the page's `theme.css`. `'light'`, `'dark'`: fixed colours in each SVG. `'system'`: both sets in each SVG, chosen by the reader's system setting, for a page without the stylesheet. |
| `theme` | the default | A theme from `createTheme`. It joins the cache key by its content. |
| `fontSet` | none | Your own fonts, from `createFontSet`. It joins the cache key by its `id`. |
| `icons` | none | An icon set, such as one from `@drawsmith/icons`. |
| `shapes` | built-in only | A list of your own shapes, `custom:<name>`, added to the built-in ones. |
| `layouts` | none | A list of your own layouts, `custom:<name>`, which a document asks for as its `layout`. |
| `defaultLayout` | none | The layout a document that names none gets: one name, or one for each kind of diagram listed. |
| `nodeSize` | none | The size of nodes a document gives none, in place of the size of their text. |
| `stackLeavesOver` | none | Tree layouts: a parent with more leaf children than this stacks them in a column. |
| `transformScene` | none | Your own drawing, applied to each scene once it is built. |
| `languages` | `['mermaid', 'drawsmith']` | The fence languages to draw. `drawsmith` blocks hold a Drawsmith document, or a file of pages, as JSON. |
| `className` | `'drawsmith'` | The class of each figure. The note above a block that was not drawn gets this class with `-note` after it. |
| `background` | `true` | Whether each diagram paints its own background. |
| `failure` | `'note'` | What to do with a block that cannot be drawn (a Mermaid type not drawn yet, an empty block, JSON that cannot be read). `'note'`: keep the code block as it was and put a short note above it, such as "This diagram is not drawn: Drawsmith does not draw `gantt` diagrams yet." `'code'`: keep the block with no note. `'throw'`: fail the file, for a site that wants its build to stop. The build never fails otherwise. Each such block also leaves a message on the file. |
| `onDiagram` | none | Called for every block, in page order, with its status, language, source, title, the whole result (SVG, document, warnings) and whether it came from the cache. |
| `cache` | `true` | Keep drawings in memory for the life of the process, keyed by a hash of the source and options. |
| `cacheDir` | none | A folder to keep drawings in across builds, one JSON file each. Delete it to start afresh. |
| `cacheKey` | none | Added to every cache key and to the drawings' ids. |

The cache key reads the source, the fence options and the plugin's options, but it cannot see inside your own code: `shapes`, `layouts`, `icons`, `nodeSize` and `transformScene` are told apart in memory by identity, and in `cacheDir` not at all. If you give any of them together with `cacheDir`, set `cacheKey`, and change it whenever what they draw changes (a new version of the package they come from is enough), or a folder kept from an earlier build goes on serving the old drawings.

`clearDrawsmithCache()` empties the memory cache.

A diagram is drawn by `renderDiagram` from `@drawsmith/core/render`, which a build step, a command-line tool or a server can call directly for an SVG string.

## Frameworks

The Fumadocs lines have been tried with Fumadocs 16 on Next.js 16, and the Astro lines with Astro 7.4. The Docusaurus lines follow its plugin interface and have not been tried yet. Use the remark plugin where a framework highlights code itself, so the diagram is drawn before the highlighter sees the block.

**Fumadocs** (`source.config.ts`, with the two stylesheets imported in `global.css`. Dark mode is a `dark` class):

```ts
import { remarkDrawsmith } from '@drawsmith/markdown';
import { defineConfig } from 'fumadocs-mdx/config';

export default defineConfig({ mdxOptions: { remarkPlugins: [remarkDrawsmith] } });
```

**Docusaurus** (`docusaurus.config.ts`. Dark mode is `data-theme="dark"`. Leave `markdown.mermaid` off):

<!-- check: skip a fragment of Docusaurus's own config -->
```ts
import { remarkDrawsmith } from '@drawsmith/markdown';

presets: [['classic', { docs: { beforeDefaultRemarkPlugins: [remarkDrawsmith] },
  theme: { customCss: ['./src/css/custom.css', require.resolve('@drawsmith/core/theme.css'), require.resolve('@drawsmith/core/fonts.css')] } }]],
```

**Astro** (`astro.config.mjs`, which MDX inherits, with the two stylesheets imported in your layout). Since Astro 7, remark plugins run only with Astro's remark processor installed:

```sh
npm install @astrojs/markdown-remark
```

```js
import { remarkDrawsmith } from '@drawsmith/markdown';
import { defineConfig } from 'astro/config';

export default defineConfig({ markdown: { remarkPlugins: [remarkDrawsmith] } });
```

## Docs

The Drawsmith docs have a guide, "Diagrams in Markdown", and a reference page for the options.

## Licence

MIT
