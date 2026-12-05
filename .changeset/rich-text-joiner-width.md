---
'@drawsmith/core': patch
---

Measures an Arabic word whose letters change face mid-word as browsers draw it. The joiner drawn at the change (U+200D) now stays in the Arabic run, takes no width and makes the letters on either side join, where before it was looked up in another table and broke the run, so such a word was measured about 8 units too wide.
