---
'@drawsmith/react': patch
---

An editing hook called outside an `EditorRoot` now names itself in its error, and says the fix: "usePlace was called outside an EditorRoot: call it in a component inside EditorRoot. The component that renders EditorRoot is outside it, so move the call into a child." Hooks built on the session, such as `usePlace`, `useViewport`, `useBox` and `useMark`, used to name `useEditorSession` or `useMarks` instead.
