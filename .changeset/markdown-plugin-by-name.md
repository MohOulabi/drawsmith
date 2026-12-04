---
'@drawsmith/markdown': minor
---

`remarkDrawsmith` is also the package's default export, and the CommonJS build's `module.exports` is the plugin itself with every named export on it, so Next.js's MDX setup under Turbopack takes the plugin by the package's name, `['@drawsmith/markdown', options]`, with no file of your own. The named exports are unchanged.
