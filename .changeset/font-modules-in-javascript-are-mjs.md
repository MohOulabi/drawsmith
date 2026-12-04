---
'@drawsmith/cli': patch
---

`drawsmith font add --format js` now names the module it writes `.mjs`, such as `atkinson-hyperlegible-400.mjs`. It is an ES module, and as `.js` in a project whose `package.json` does not say `"type": "module"` Node printed a warning about the module type each time a font set imported it. `buildFontModule` in `@drawsmith/cli/font` gives the same `.mjs` name as `fileName`. A name given with `--out` is kept as given. A `.js` file of the same name from before is left as it was, and the command says to import the `.mjs` file in its place.
