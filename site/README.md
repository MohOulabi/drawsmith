# The site

Drawsmith's docs, home page and editor page, built with Next.js and
Fumadocs into plain files. How to write code for a docs page is in
[WRITING-CODE.md](WRITING-CODE.md).

## Building it on a host

- **Node and Bun.** Node 22 (the build is tried on 22.20) and Bun 1.4.4,
  the version the repository's `packageManager` names.
- **Memory.** Give it 8 GB. The build holds about 4.5 GB at its highest,
  while Next compiles the site, on a machine of 14 cores. Most of that is
  Next's own compiler (about 2.5 GB) and one process per core that turns
  the MDX into pages (about 120 MB each), so a builder with fewer cores
  needs less.
- **Commands.** From the repository's root:

  ```sh
  bun install --frozen-lockfile
  bun run build
  bun run --cwd site build
  ```

  The first build makes the packages the site imports. The second builds
  the registry, the reference data, the pages, the Markdown copies and the
  wall.
- **Output.** `site/out`, every page as a file, served as it is. The
  Markdown copy of a docs page sits beside it (`/docs/learn/install.md`).
- **On 4 GB.** Set `SITE_BUILD_WORKERS=2` so two workers make the pages,
  not four, and use a builder of four cores or fewer. This has been worked
  out from the measured parts, not tried on such a builder.

Raising Node's heap with `NODE_OPTIONS=--max-old-space-size` does not cap
the build: Next leaves it out for the workers that make the pages, and its
compiler's memory is not on that heap.

`bun scripts/build-memory.ts` (from `site/`, with the packages built)
builds the site from nothing as a host would, prints each step's time and
memory, and fails when a step holds more than its ceiling. It takes a few
minutes, so the everyday check does not run it.
