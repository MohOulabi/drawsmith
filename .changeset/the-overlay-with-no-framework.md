---
'@drawsmith/dom': minor
'@drawsmith/react': minor
---

The look of everything drawn over the diagram while it is edited is defined once, with no framework, so a page with no framework draws the overlay the canvas draws and may replace a look of it.

**Adds.**

- `@drawsmith/dom/looks`: `defaultLooks`, the library's look of every overlay as a function from one item to a short list of drawing records (`OverlayRecord`: `path`, `rect`, `circle`, `line`, `text` and `g`, each an SVG element with its attributes as React spells them), and `layOutOverlay(overlay, options)`, which turns the overlay a session hands out into the items to draw, each with the library's look, its state words and the place a host's look of it goes. The item types (`SelectionItem`, `ConnectPointItem` and the rest, `OverlayItems`, `LookName`) live here, and `@drawsmith/react/edit` restates them with `default` as an element.
- `@drawsmith/dom/overlay`: `drawOverlays(editor, layer, looks?)` keeps an SVG group in step with a session's overlay, changing only the elements whose records changed. A look given in `looks` replaces one overlay's: what it returns is put in a group at the item's place with the overlay's name and state words, and the press, its reach, the keys and what is said stay the library's. `item.default` is the library's look of the item. An overlay is turned off with `createEditor`'s `overlays`, as before.

**Changes.** `<Canvas>` draws its overlay from the same records. Its markup is unchanged.
