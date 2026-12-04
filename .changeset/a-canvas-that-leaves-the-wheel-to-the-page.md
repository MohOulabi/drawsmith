---
'@drawsmith/dom': minor
'@drawsmith/react': minor
---

A canvas set in a page that scrolls can leave the wheel and a swipe to the page until it is pressed: `pressToPan` on `createEditor` and on `Canvas`. A click or a tap makes it pan, and Escape or a press outside gives the page its scroll back. Zooming with Ctrl or Cmd and the wheel, or a pinch, works at any time. The element carries `data-drawsmith-press-to-pan`, and `data-drawsmith-engaged` while it pans, for a page to show a hint. A fitted view also leaves the wheel to the page while it follows a diagram that grows.
