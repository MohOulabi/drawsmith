---
'@drawsmith/react': patch
---

A `Canvas` whose host gives it no height is 480 pixels tall instead of 0, so it no longer shows a blank page. A canvas that has no size yet, in a hidden tab or a closed dialog, waits unseen and takes that height from its first paint, and any height the host gives, now or later, wins.
