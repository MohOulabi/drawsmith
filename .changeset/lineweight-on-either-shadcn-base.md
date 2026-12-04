---
'@drawsmith/registry': patch
---

The editor now installs into a shadcn project on either base, Radix or Base UI. Each file is delivered as `registry:file`, which the shadcn command writes as given, so it no longer rewrites the editor's `asChild` into Base UI's `render` while its imports stay `radix-ui`, which failed the build with type errors. The files import each other relative to where they land, so they need no alias, and they bring `radix-ui` as their own dependency.
