# Working on @drawsmith/markdown

Notes for changing this package inside the repository. Run these from `packages/markdown`, after `bun run build` at the root.

`bun run proof` builds a page from `scripts/proof.md` into `proof/`, which git ignores, with both stylesheets and a light and dark switch. `bun run check:proof` opens that page in a headless Chrome and checks it, axe included.

The Fumadocs lines in the README are the ones the docs site in this repository runs. The Astro lines were tried with Astro 7.4. The Docusaurus and unified lines have not been run.
