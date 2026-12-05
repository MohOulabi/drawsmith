---
'@drawsmith/dom': minor
'@drawsmith/react': minor
---

When text that arrives opens a box as a frame (a state that becomes a composite state) after a person changed that box, or while a step of theirs names it, the frame now appears. The box stays as the person left it, and the frame is written beside it under another id with what it holds, so Undo and Redo of the person's steps keep working on the box. The writing reports it once as the warning `stream-frame-beside` (`StreamFrameBeside`, with the box's `id`), and takes the box away later once nobody's step names it and it is as the writing left it. Before, the frame never appeared and what it held was left outside. While the box is held the frame still waits.
