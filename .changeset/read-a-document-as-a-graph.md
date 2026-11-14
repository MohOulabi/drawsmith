---
'@drawsmith/core': minor
---

A document can be read as a graph, for a program that runs what is drawn.

**Adds.**

- The entry `@drawsmith/core/graph` with `readGraph(doc)` (`DocGraph`, `GraphLink`, `PortLinks`, `IgnoredEdge`): every node with the edges in and out of it in document order, grouped by the point they leave or arrive at (`successors`, `predecessors`), the nodes nothing leads to (`starts`), that lead nowhere (`ends`) and that no start reaches (`unreachable`), whether the graph has cycles and which edges close them (`hasCycles`, `closing`), and an order to walk it in (`order`), each decided by document order so the same document gives the same answers in every runtime. Hidden edges, sequence messages and edges to a group are left out and listed with the reason (`ignored`). It reads and changes nothing, loads nothing else of the engine, and is linear in nodes and edges. No other public way read a document as a graph: the layouts each walk it their own way inside.
