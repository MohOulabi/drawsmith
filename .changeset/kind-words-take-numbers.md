---
'@drawsmith/core': minor
'@drawsmith/dom': minor
---

A kind's words that hold a number now write it as the editor's language does, so the sequence diagram's `Tail {length}` shows Arabic digits in Arabic again, as it did before the sequence diagram became a kind.

**Adds.**

- `KindContext.number(n)`, a number written as the editor's language writes it, for any kind's word filled with a number.
- `Labels.number(n)`, how a dictionary writes a number. The English dictionary writes it as it is, and Lineweight's Arabic dictionary in `registry/` writes it with `toLocaleString('ar')`, as its other numbers are.

**Changes.** A full dictionary of a host's own needs `number` to compile. A partial one passed to an editor keeps the English one.
