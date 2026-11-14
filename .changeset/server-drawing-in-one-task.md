---
'@drawsmith/core': patch
'@drawsmith/react': patch
---

`ServerDiagram` and `StaticDiagram` build in a Next 16 app with `cacheComponents` on, with no `Suspense` or cached component round them.

- ELK in the same thread (servers, build steps, workers) now answers in the turn of the event loop it was asked in. elkjs's own in-thread runner passed every message and answer through a timer, so a layout took two turns, and Next's prerender, which renders in one task and stops at the next, took the drawing for unfinished data and refused the page.
- The ids the server entry gives a diagram's scoped colours and description are made from the input's fingerprint and a count, with nothing random: Next refuses a prerendered page that reads `Math.random()`.
- `useDiagramScene` (and so `Diagram`) starts an input that waited for the drawing in flight at the next frame, not in the same task. With layout in the same thread a drawing now finishes in the task it began in, and the next one starting at once would have left the finished drawing unpainted and the page unanswering until both were done.
