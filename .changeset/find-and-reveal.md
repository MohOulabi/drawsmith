---
'@drawsmith/react': minor
---

Adds finding elements by their words and bringing them into view. `findElements(doc, query)` is the one rule for finding elements by name, label, a group's title and box rows, with case, accents and the ways of writing Arabic letters ignored, in the element list's order and with what matched and where (`ElementMatch`, `TextMatch`, `MatchField`); `useFindElements(query)` is the same over the document of an `EditorRoot`. `EditorSession.reveal(ids)` and `ViewportValue.reveal(ids)` glide the view to elements as the keyboard walk does, and `fitSelection` is a session action. `ViewportController.set` takes options and returns the view it set. `findElements` and `elementTree` are React-free and live in the editor's `elements` module; the hook keeps only the memo.
