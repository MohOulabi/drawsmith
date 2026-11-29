---
'@drawsmith/core': minor
---

`fromDrawio` now says which fonts a file asks for. Its result gains `fonts`, a list of `DrawioFont`: each family the page's shapes, groups and lines name, once, with `source`, where the file says to get it (draw.io's `fontSource`), and `count`, how many of them use it. A source is kept only when it is an `http` or `https` address that passes the check links pass, and one that is not is left out with an `unsafe-link` note. Nothing is fetched, as before: a host that wants a font loads it itself, from a source it trusts. The Mermaid and PlantUML readers give no such list, since their text never says where a font comes from.

The ready-made editor's import dialog says in one line, in English or Arabic, when a file uses a font the page has not loaded (`importFontsMissing` in its dictionary, `data-slot='import-fonts'`). It offers nothing that fetches the font.
