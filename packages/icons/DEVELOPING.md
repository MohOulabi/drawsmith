# Working on @drawsmith/icons

Notes for changing this package inside the repository.

The built-in icons are generated into `src/glyphs` from Lucide and Phosphor, which are dev dependencies of this package only. To generate them again, run this from `packages/icons`:

```sh
bun run generate
```

`scripts/geometry.test.ts` draws every built-in icon and its library's own SVG with resvg and compares the pixels, so a change to the SVG reader is judged by something other than the reader. After generating icons that the drawing scripts draw, run `bun scripts/svg/determinism.ts --update` from `packages/core`.
