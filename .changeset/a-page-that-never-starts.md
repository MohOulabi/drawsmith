---
'@drawsmith/react': patch
---

A `Diagram` whose page never runs its script (a Next.js dev server opened at another address than the one it printed refuses its own live connection, and the page never starts) no longer waits in silence for ever: after 20 seconds the server's markup says the page's script has not started, to reload, and on a development server to open the address it printed. Once the script runs these words are taken out before they are ever seen, and a host's own `renderLoading` is left as it is.
