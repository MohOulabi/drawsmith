---
'@drawsmith/dom': minor
---

The selection rectangle takes a node as soon as it touches it, and shows what letting go would select while it is drawn.

**Adds.**

- `feel.marquee.rule`, a `MarqueeRule`: the nodes it touches and the lines and frames wholly inside it (`touch-nodes`, the default), everything wholly inside it (`inside`, the rule before), or everything it touches (`touch`). Alt held as it is let go turns `touch` into `inside` and the other two into `touch`.
- `GestureOverlay.selecting`: what a gesture would select, outlined in place of the selection while it runs. The selection rectangle fills it as it is drawn.

**Changes.**

- By default a drag no longer has to cover a node whole to select it. Give `feel: { marquee: { rule: 'inside' } }` for the rule before.
