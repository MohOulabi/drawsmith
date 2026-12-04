---
'@drawsmith/react': patch
---

A drag that starts on a button inside a node's own content (`renderNode`) no longer selects the words on the page. Elements marked with `data-drawsmith-own-input` still let their text be selected; a button so marked, or one inside such an element, now selects nothing, as a button on a page does.
