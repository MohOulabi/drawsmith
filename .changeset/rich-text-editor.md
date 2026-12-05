---
'@drawsmith/core': minor
'@drawsmith/dom': minor
'@drawsmith/react': minor
---

Edits labels in several looks. The text field's record (`TextField`) carries the label's `runs`, which the session keeps in step with what is typed, and `FieldEvent` gains `select`, the field's selection as offsets of its text, which the canvas's field reports. In the field, Mod+B, Mod+I, Mod+U and Mod+Shift+X turn bold, italic, underline and a line through on over the selection, or off where all of it has them, and Mod+\ clears every look; the label is saved with its runs when the field closes, a change of looks alone included. `relabel` takes `runs` beside `label` (a list sets them, `null` takes them away), and `refitRuns` in `@drawsmith/core/edit` fits runs to a new text of their label. `styleSelection` and `useStyle` take `italic`, `underline` and `strikethrough` for whole labels.
