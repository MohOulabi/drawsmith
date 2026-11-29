---
'@drawsmith/core': minor
---

Warnings carry the values a host needs to say them in its own language. Every warning keeps its English `message`, and a few now carry plain values beside it. The draw.io reader's `DrawioWarning` adds `given`, what the file wrote (the shape, the arrowhead, the line style, the key and value that could not be read, or the style keys left out), `drawnAs`, the built-in drawn instead, `count`, how many pages, layers, labels or warnings not listed, and `page`, the page's name. The draw.io writer's `DrawioWriteWarning` adds `given` and `drawnAs` on a `stand-in` warning: the host's shape and the built-in it is written as. `MermaidWarning`, `PlantUMLWarning` and the Mermaid parser's `ParseWarning` add `count` on `too-many-warnings`. A host keeps one sentence for each code and fills it from these, and shows the `message` for a code it has no sentence for.

In the ready-made editor's dictionary, `importWarningCodes` and `exportWarningCodes` hold a sentence for each code of the readers and writers its import and export dialogs show, and `importWarningAbout` says one warning about one shape, line or line of text. The Arabic dictionary fills them for every code, so an Arabic editor lists what an import or an export changed in Arabic, grouped lines included. The English dictionary leaves them empty and shows each warning's own sentence, as before.
