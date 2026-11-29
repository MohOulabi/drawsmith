---
'@drawsmith/core': patch
'@drawsmith/dom': patch
---

A canvas of many mind maps redraws faster after an edit beside them. A map that did not change is no longer cut out of the document again, its branch shapes are not worked out again, and a shape moved beside the maps does not read them. With 2,000 topics in 40 maps, relabelling a shape beside them now costs about what it costs with the same shapes free, and an arrow key about 1.2 times.
