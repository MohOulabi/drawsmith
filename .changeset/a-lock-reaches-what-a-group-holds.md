---
'@drawsmith/core': minor
'@drawsmith/dom': minor
'@drawsmith/react': minor
---

A lock on a group now reaches everything it holds. `locked` on a frame, a plain group, a stack or a region locks every member inside it, at any depth, whatever the member says itself. In the editor a member is refused as a locked node is: it is not moved, resized, turned, restyled, renamed, connected or deleted. A locked group also takes nothing in and lets nothing out: no shape placed into it, no topic added with Tab or Enter, no card dropped into a locked column, no new lifeline, no text typed into it, and nothing dragged over it joins it. Its members keep their order, and a copy of a member that is pasted lands outside it. A line a locked mind map or sequence diagram draws is locked with it. A line between two locked nodes is still not locked by them. Members can still be selected and keep their own `locked`, so unlocking the group leaves locked only what says so itself. Ops and a program's own edits are not held back, as before.

This changes what the field means: before, a locked group held only itself, and its members could be moved, renamed and deleted one by one.

Adds `lockedBy(doc, id)` in `@drawsmith/core/svg`, the one answer to what holds an element still: the element itself, the nearest locked group round it, or nothing. Every command, gesture and hook asks it, and the ready-made editor's inspector uses it to say which group a selected member is locked with. `connect` and `connectSelected` now refuse a locked end, as drawing a line by hand already did. `relabel`, `renameGroup`, `setRow`, `addRow` and `removeRow` refuse a locked element, and `patch` leaves its `label`, `name`, `link` and `compartments` as they are, so the inspector agrees with the canvas's text field, which never opened on a locked element. The ready-made inspector shows those fields and Position and size turned off for a locked element, and the element list shows a member locked through its group with the lock, in the softer ink of a lock that is not its own, and a title naming the group. Its lock button still sets only its own lock.
