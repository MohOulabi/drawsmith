---
'@drawsmith/cli': minor
---

Adds `--pack <module>` to `render`, `layout`, `check` and `convert`. The module's default export, or its export named `pack`, is a pack: an object with any of `shapes`, `layouts`, `rules`, `commands` and `icons`. A render from a shell then draws your own shapes and icons, `layout` lays out with your layouts, `check` runs your rules and `convert --to mermaid` writes each of your shapes as its stand-in, none of which the command line could be given before. The flag may repeat, the packs joined in the order given as `combinePacks` joins them, after any lists given to `run` from code. A pack's icons are drawn before the built-in ones. A module that cannot be loaded or exports no pack is a usage mistake (exit code 2). The module is imported and run with the rights of whoever runs the command, so name only a file you trust.
