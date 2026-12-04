---
'@drawsmith/dom': patch
'@drawsmith/react': patch
---

`replaceDoc` makes a mind map or a sequence diagram one region before laying it out, as `addBeside` and the editor's own load do. Before, an imported sequence diagram put in place of the diagram was laid out whole, so its lifelines were written `x` and `y` and its messages no `y`, and the editor then kept the layout note `sequence-positions-ignored` that nothing showed. Its members now hold no place, and the note is not given.

`useImportDoc().replace` in `@drawsmith/react/edit` follows: the document it leaves is a free canvas holding the region, with the diagram's rule, `direction` and `oneSided` on the region's `layout`, as the editor already turned it once drawn.
