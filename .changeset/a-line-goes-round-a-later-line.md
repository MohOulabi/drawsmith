---
'@drawsmith/core': patch
---

A line routed early now goes round one routed after it where it can. When the later line still crosses it, the early line is searched again and takes its new way only if that removes the crossing without adding bends or other crossings. In the AWS three-tier sample the dashed line to Secrets Manager no longer crosses the logs line.
