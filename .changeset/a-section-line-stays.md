---
'@drawsmith/core': patch
---

When the first message of a fragment's later section (`else`, `and`, `option`) is moved to another turn, the section now starts at the message after it, as a range's start does, so the dashed line stays where it was and the moved message changes section. Before, `branches[].at` followed the moved message, so the line rode up or down with it, out of the fragment at times. No saved document draws differently.
