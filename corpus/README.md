# Test corpus

The shared test input for Drawsmith: 84 diagrams written the way people and models actually write them, as Mermaid and as Drawsmith JSON. Schema validation and the text measurement checks run on it today; later it drives layout, routing, the Mermaid parser, visual regression, round-trip tests and the side-by-side comparison with Mermaid.

Realism and variety matter more than count. The diagrams use real service names, real schemas and real protocols, and they cover the syntax that breaks importers: nested subgraphs, edges between subgraphs, fragments, every relation type, Arabic and mixed-direction text, very long labels, and the messy output models produce.

## Layout

```
corpus/
  manifest.json          one entry per file: kind, counts, tags, source, licence, expect
  mermaid/<kind>/*.mmd   hand-written Mermaid (flowchart, sequence, class, er, state, mindmap, architecture)
  mermaid/messy/*.mmd    deliberately messy model-style input
  json/<kind>/*.json     hand-written Drawsmith JSON documents (format version 1)
  json/templates/*.json  the earlier playground's opening diagram and starter templates
  stress/*               generated large files (do not edit by hand)
  scripts/generate-stress.ts   deterministic generator for stress/
  scripts/manifest-format.ts   manifest types and the formatter the generator uses
```

The architecture sample (`mermaid/flowchart/architecture.mmd`) is the first manifest entry and the reference case: four subgraphs in flow order, parallel edges and edge labels that the earlier layout got wrong. `json/flowchart/architecture.json` is the same diagram as Drawsmith JSON.

Every JSON file is a valid version 1 document as it stands: `validateDoc` accepts it and `coerceDoc` returns it unchanged, with nothing to report. They were first written in an earlier draft of the format and converted once, keeping what each file says and leaving what it left unsaid to version 1's defaults. The schema and coercion tests and the text checks in `packages/core` read these folders by relative path.

## What `expect` means

For a JSON entry, `expect` is `parse`: the file is a valid document. For a Mermaid entry, `expect` (`parse` or `fail`) records how the importer of the earlier playground, which came before these packages, handled the file at commit `746a005` of its repository; the tables below say what went wrong with each file marked `fail`. That importer and its check stay behind, and a new check arrives with the new Mermaid parser.

A file counts as parsed only when the result is sensible, not just when nothing threw: node, edge and group counts match the manifest (see the counting rules below), ids are clean, no label carries leftover markup, nothing the file gave is dropped, and any finer checks in the entry's `detail` hold (expected labels, class member counts, sequence fragments, notes and activation ranges).

## Counting rules

Counts in the manifest describe the diagram as its author meant it, not what an importer happens to produce.

| Kind | nodes | edges | groups |
| --- | --- | --- | --- |
| flowchart, network, org, mindmap, class, er | every node that is not a container | every edge or link (an invisible `~~~` link counts) | groups, whether drawn as frames or not |
| sequence | participants and actors | messages | participant boxes |
| state | states, pseudo-states (choice, fork, join) and each `[*]` start or end marker per scope | transitions | composite states |
| mindmap | every node including the root | parent to child links | none |

Sequence entries also carry `detail.fragments`, `detail.notes` and, where activations matter, `detail.activations`: one `{on, from, to}` per bar with inclusive 0-based message indices. An explicit `activate X` starts at the next message.

Class entries carry `detail.members`: fields plus methods per class, as written.

## Regenerating the stress files

```bash
bun corpus/scripts/generate-stress.ts
```

The generator uses a seeded PRNG (mulberry32), so it writes the same bytes on every run. It rewrites the files in `stress/` and replaces the `stress/` entries in `manifest.json` with fresh counts, leaving the hand-written entries alone. The JSON files put one node, edge or group per line so diffs stay readable. Biome leaves `manifest.json`, `json/` and `stress/` alone for the same reason.

What the stress files look like:

- **erd-300**: 300 tables in 25 modules (iam, org, catalog, sales, billing, ...). Each module has a root table that the rest of the module references, plus a few links inside the module. Hub tables are referenced from everywhere: `iam_users` from 147 tables, `org_organizations` from 105, then products, orders and CRM accounts. Five tables reference themselves.
- **services-2000**: 2,000 nodes and 5,065 edges. An edge tier of gateways and BFFs, a platform cluster (auth, config, feature flags, Kafka, ...), and 40 domains whose sizes follow a long tail (198 nodes for the largest, 8 for the smallest). Each domain has an API, workers, stores, caches and topics. Platform services are hubs (`auth-service` has 313 callers). Cross-domain calls favour a few popular domains, topics are consumed across domains, and 24 pairs of domain APIs call each other back, which makes cycles.
- **deps-5000**: 5,000 packages and 10,844 dependencies in four layers: apps, feature packages, internal libraries (grouped by scope into 25 groups) and a long tail of third-party packages where a handful are depended on by hundreds. Forty pairs of internal libraries depend on each other.
- **fan-out-300**: one feature-flag service read by 300 services.
- **long-chain-800**: 800 database migrations applied in order.
- **cycles-claims-150**: an insurance claim workflow of 150 steps in 8 stages, with fast-track skips and many rework back-edges.

The large graphs are coordinate-less JSON (missing positions mean "lay me out"). Mermaid versions exist up to 2,000 nodes; `deps-5000` has none.

## Sources and licences

Every diagram was written for this corpus and is MIT licensed with the repository. The architecture sample is copied verbatim from a review of the earlier playground by the same author. The files in `json/templates/` are the earlier playground's opening diagram and starter templates, also by the same author. Nothing was adapted from third-party projects. People named in `json/org/engineering-org.json` are fictional; there is no company-internal or personal data.

## Files

| File | Kind | Exercises | Source | Licence | Expect |
| --- | --- | --- | --- | --- | --- |
| mermaid/flowchart/architecture.mmd | flowchart | the architecture sample: four subgraphs in flow order, parallel edges, two edge labels, a dotted return edge | own, verbatim | MIT | parse |
| mermaid/flowchart/ci-cd-pipeline.mmd | flowchart | subgraphs with their own `direction`, thick and dotted links, `classDef`, `class`, `style`, `linkStyle`, two labelled edges between the same pair | own | MIT | parse |
| mermaid/flowchart/checkout-flow.mmd | flowchart | top to bottom with many decisions, pipe labels, loops back to earlier steps, mixed shapes | own | MIT | parse |
| mermaid/flowchart/k8s-cluster.mmd | flowchart | subgraphs nested four deep, edges from subgraphs, a node mentioned in two nested subgraphs | own | MIT | parse |
| mermaid/flowchart/data-pipeline.mmd | flowchart | `graph` keyword, `&` fan-in and fan-out, labelled chains, open links | own | MIT | parse |
| mermaid/flowchart/long-labels-incident.mmd | flowchart | paragraph-length node and edge labels, `<br/>` line breaks, quoted labels | own | MIT | parse |
| mermaid/flowchart/document-approval-shapes.mmd | flowchart | every classic node shape and every link style the importer knows | own | MIT | parse |
| mermaid/flowchart/ml-training-bt.mmd | flowchart | bottom to top direction | own | MIT | parse |
| mermaid/flowchart/microservices-mesh.mmd | flowchart | subgraph-to-subgraph edges, quoted subgraph titles, an event loop | own | MIT | parse |
| mermaid/flowchart/rtl-financing-request.mmd | flowchart | Arabic labels throughout, right to left | own | MIT | parse |
| mermaid/flowchart/mixed-ar-en-release.mmd | flowchart | Arabic and English in the same label (bidi), emoji | own | MIT | parse |
| mermaid/flowchart/cjk-emoji-release.mmd | flowchart | Chinese, Japanese, Korean and emoji labels | own | MIT | parse |
| mermaid/flowchart/mermaid11-shape-syntax.mmd | flowchart | Mermaid 11 `node@{ shape: ..., label: ... }` | own | MIT | parse |
| mermaid/flowchart/class-shorthand-styling.mmd | flowchart | `:::class` after a label and on a bare id | own | MIT | parse |
| mermaid/flowchart/asymmetric-and-double-circle.mmd | flowchart | `>flag]` and `(((double circle)))` shapes | own | MIT | fail |
| mermaid/flowchart/self-loop-polling.mmd | flowchart | self-loops | own | MIT | fail |
| mermaid/flowchart/edge-ids-and-invisible-links.mmd | flowchart | Mermaid 11 edge ids, edge animation statements, `~~~` | own | MIT | fail |
| mermaid/flowchart/markdown-strings.mmd | flowchart | multi-line Markdown strings, `#quot;` entity codes | own | MIT | fail |
| mermaid/messy/model-reply-fenced.mmd | flowchart | a chat reply with prose around a fenced block; quotes inside an unquoted label | own | MIT | parse |
| mermaid/messy/stray-prose-lines.mmd | flowchart | prose lines mixed into the body, no fence | own | MIT | fail |
| mermaid/messy/mixed-case-keywords.mmd | flowchart | `Graph`, `Subgraph`, `END`, `STYLE`, `ClassDef` | own | MIT | parse |
| mermaid/messy/truncated-stream.mmd | flowchart | input cut off mid-label, as a stream looks | own | MIT | parse |
| mermaid/messy/unclosed-subgraph.mmd | flowchart | two subgraphs never closed | own | MIT | parse |
| mermaid/messy/semicolons-and-comments.mmd | flowchart | front matter, `%%` comments, `;` separators, no spaces around links | own | MIT | parse |
| mermaid/messy/er-lines-under-flowchart.mmd | flowchart | ER syntax under a flowchart header (a common model slip) | own | MIT | fail |
| mermaid/messy/sequence-with-explanations.mmd | sequence | prose lines containing `->` inside a sequence | own | MIT | fail |
| mermaid/messy/class-unclosed-brace.mmd | class | a class block never closed | own | MIT | fail |
| mermaid/sequence/checkout-payment.mmd | sequence | actors, aliases, alt/else, opt, notes over two participants, explicit activations, self-messages, async arrows, autonumber | own | MIT | parse |
| mermaid/sequence/oauth-pkce.mmd | sequence | OAuth PKCE, loop, opt, long message labels with URLs | own | MIT | parse |
| mermaid/sequence/realtime-chat.mmd | sequence | par/and, critical/option, break, `--x` | own | MIT | parse |
| mermaid/sequence/travel-booking-saga.mmd | sequence | rect, a loop nested in alt/else, notes, activations | own | MIT | parse |
| mermaid/sequence/activation-shorthand.mmd | sequence | `+`/`-` activation shorthand on arrows, nested activations | own | MIT | fail |
| mermaid/sequence/ci-runner-lifecycle.mmd | sequence | box (with and without colour), create participant, destroy | own | MIT | parse |
| mermaid/sequence/rtl-instant-transfer.mmd | sequence | Arabic participants and messages, alt/else, activation | own | MIT | parse |
| mermaid/class/ecommerce-domain.mmd | class | compartments, enumeration and interface stereotypes, cardinalities, `<\|--`, `<\|..`, `*--`, `o--`, `-->`, `..>`, `--`, `..`, colon members | own | MIT | parse |
| mermaid/class/notification-channels.mmd | class | abstract class, visibility markers, `--\|>`, `..\|>`, `--*`, `--o`, `<--`, `<..` | own | MIT | parse |
| mermaid/class/library-lending.mmd | class | cardinality on every relation, notes | own | MIT | parse |
| mermaid/class/generics-lollipop-self.mmd | class | generics `~T~`, namespace, lollipop `()--`, self-association | own | MIT | fail |
| mermaid/er/saas-billing.mmd | er | every crow's foot end, PK, FK, UK, attribute comments | own | MIT | fail |
| mermaid/er/clinic-appointments.mmd | er | entities before relationships, zero-or-one to zero-or-one | own | MIT | fail |
| mermaid/er/blog-cms-aliases.mmd | er | entity aliases, composite keys, self-relation, non-identifying `..` | own | MIT | fail |
| mermaid/state/order-lifecycle.mmd | state | start and end, composite, choice, multi-line note | own | MIT | fail |
| mermaid/state/tcp-connection.mmd | state | dense cycles, labelled transitions, left to right | own | MIT | fail |
| mermaid/state/media-player-concurrent.mmd | state | concurrent regions, fork and join, `state "..." as X` | own | MIT | fail |
| mermaid/mindmap/product-launch.mmd | mindmap | three levels, an icon line | own | MIT | fail |
| mermaid/mindmap/platform-engineering-shapes.mmd | mindmap | every mind map node shape | own | MIT | fail |
| mermaid/mindmap/rtl-ramadan-campaign.mmd | mindmap | Arabic throughout | own | MIT | fail |
| mermaid/architecture/aws-serverless.mmd | architecture | `architecture-beta` with group, icons and edge ports | own | MIT | fail |
| json/flowchart/architecture.json | flowchart | the architecture sample as model-style JSON: semantic ids, a group per tier, icons, no positions | own | MIT | parse |
| json/flowchart/saved-employee-onboarding.json | flowchart | as the earlier playground saved it: positions, nested groups not drawn as frames, ports, a waypoint, fill, grid | own | MIT | parse |
| json/flowchart/saved-hidden-elements.json | flowchart | a hidden node and a hidden edge | own | MIT | parse |
| json/sequence/password-login-mfa.json | sequence | lifelines, typed messages, fragment with a branch, activation bar, note, self-message | own | MIT | parse |
| json/class/event-sourcing.json | class | compartments, stereotypes, inheritance, realization, composition, dependency | own | MIT | parse |
| json/er/saas-billing.json | er | table nodes with a compartment of PK/FK rows, cardinality labels | own | MIT | parse |
| json/state/order-lifecycle.json | state | state machine with the built-in shapes: circle, final, diamond, note, and a group for the composite | own | MIT | parse |
| json/mindmap/product-launch.json | mindmap | radial layout, icon | own | MIT | parse |
| json/org/engineering-org.json | org | four-level tree, two-line labels, a dotted-line report | own | MIT | parse |
| json/org/rtl-municipality-org.json | org | Arabic org chart with saved right-to-left positions and ports | own | MIT | parse |
| json/network/branch-office.json | network | icons, VLANs as groups, dual uplinks | own | MIT | parse |
| json/network/aws-three-tier.json | network | region, VPC and zones as nested groups, an edge from a group | own | MIT | parse |
| json/templates/sample.json | free | the playground's opening diagram: a small flowchart above a four-participant sequence, with positions | own, earlier playground | MIT | parse |
| json/templates/flowchart.json | flowchart | order entry with the ANSI flowchart shapes, two decisions and loops back | own, earlier playground | MIT | parse |
| json/templates/dependency.json | flowchart | service dependency map: web app, gateway, services, stores and an external API | own, earlier playground | MIT | parse |
| json/templates/network.json | network | small network with icons: a user, firewall, router, switch, web, app and database servers, and a CDN | own, earlier playground | MIT | parse |
| json/templates/uml.json | class | UML class starter: an abstract class, two subclasses and an owner | own, earlier playground | MIT | parse |
| json/templates/erd.json | er | ERD starter: users, orders and order items as tables | own, earlier playground | MIT | parse |
| json/templates/usecase.json | free | use case starter: two actors and five use cases | own, earlier playground | MIT | parse |
| json/templates/activity.json | flowchart | activity diagram starter: start, decision, fork and join bars, final node | own, earlier playground | MIT | parse |
| json/templates/component.json | free | component diagram starter: components joined through lollipop and socket interfaces | own, earlier playground | MIT | parse |
| json/templates/deployment.json | free | deployment diagram starter: four servers as cubes and the components deployed on them | own, earlier playground | MIT | parse |
| json/templates/c4.json | free | C4 container starter: a person and four containers, each with a stereotype, its technology and a description | own, earlier playground | MIT | parse |
| json/templates/swimlane.json | flowchart | swimlane starter: three lanes as groups with bounds, members placed inside them | own, earlier playground | MIT | parse |
| json/templates/journey.json | flowchart | customer journey starter: four stages, the touchpoint at each and how the customer feels, placed by hand | own, earlier playground | MIT | parse |
| stress/erd-300.mmd | er | 300 tables, hubs, modules, self-references | generated | MIT | fail |
| stress/erd-300.json | er | the same 300 tables as JSON | generated | MIT | parse |
| stress/services-2000.mmd | flowchart | 2,000 nodes in 42 subgraphs, hubs, long tail, cycles | generated | MIT | parse |
| stress/services-2000.json | flowchart | the same service graph as JSON with a group per subgraph | generated | MIT | parse |
| stress/deps-5000.json | flowchart | 5,000 packages in layers, 25 scope groups, very popular hubs, cycles | generated | MIT | parse |
| stress/fan-out-300.mmd | flowchart | one node with 300 out-edges | generated | MIT | parse |
| stress/fan-out-300.json | flowchart | the same fan-out as JSON | generated | MIT | parse |
| stress/long-chain-800.mmd | flowchart | an 800-node chain | generated | MIT | parse |
| stress/long-chain-800.json | flowchart | the same chain as JSON | generated | MIT | parse |
| stress/cycles-claims-150.mmd | flowchart | 150 steps with many back-edges and skip edges, edge labels | generated | MIT | parse |
| stress/cycles-claims-150.json | flowchart | the same workflow as JSON | generated | MIT | parse |

## Expected failures

How the earlier importer handled each file marked `fail`.

### Unsupported diagram types (rejected with a clear error)

| File | Reason |
| --- | --- |
| mermaid/er/*.mmd (3), stress/erd-300.mmd | `erDiagram` is rejected: ER was not supported |
| mermaid/state/*.mmd (3) | `stateDiagram-v2` is rejected: state diagrams were not supported |
| mermaid/mindmap/*.mmd (3) | `mindmap` is rejected: mind maps were not supported |
| mermaid/architecture/aws-serverless.mmd | `architecture-beta` is rejected (planned for 1.x) |

### Known importer gaps (valid input that is silently mangled)

These are the cases the corpus exists to expose. Each is valid Mermaid (or a valid document) of a supported kind that the earlier code imported without an error but got wrong.

| File | What goes wrong |
| --- | --- |
| mermaid/flowchart/asymmetric-and-double-circle.mmd | `>text]` is not in the shape table, so `signup>Signup form submitted]` becomes the node id. `(((text)))` imports as a circle labelled `(Active account)` |
| mermaid/flowchart/self-loop-polling.mmd | the importer emits both self-loops, then `coerceDoc` drops every flow self-loop (only lifeline self-messages survive). 4 edges instead of 6 |
| mermaid/flowchart/edge-ids-and-invisible-links.mmd | edge ids and `e1@{ ... }` statements are skipped, but the invisible `cdn ~~~ api` link is not imported: `coerceDoc` drops `hidden`, so there is no edge that would stay invisible, and the importer emits none. 4 edges instead of 5 |
| mermaid/flowchart/markdown-strings.mmd | lines are split before strings are read, so a Markdown string spanning two lines becomes extra nodes; backticks and `#quot;` stay literal |
| mermaid/sequence/activation-shorthand.mmd | in `ES-->>-Api` the `-` deactivates the sender (ES) in Mermaid; the importer deactivates the receiver (Api). Bars end early or run to the end of the diagram |
| mermaid/class/generics-lollipop-self.mmd | `Repository~T~` keeps the tildes in its id, so the class cannot be referred to as `Repository`; the lollipop `()--` creates a node `Auditable ()`; a `..` inside a left-hand cardinality (`Employee "0..1" --> "*" Employee`) is read as the relation itself, creating a node `Employee "0`; and `coerceDoc` would drop the self-association anyway |

### Messy input that should produce warnings, not nodes

| File | What goes wrong |
| --- | --- |
| mermaid/messy/stray-prose-lines.mmd | each prose line becomes a node (`Here is the refund process:`, `I hope this helps!`) |
| mermaid/messy/er-lines-under-flowchart.mmd | `CUSTOMER \|\|--o{ ORDER : places` becomes nodes such as `CUSTOMER \|\|` and `ORDER \|\|--\|` joined by edges, with no warning. The manifest expects 0 nodes: a correct importer reports these lines |
| mermaid/messy/sequence-with-explanations.mmd | prose lines that contain `->` become messages between new participants named `1. The user then logs in` and `Finally the app` |
| mermaid/messy/class-unclosed-brace.mmd | the open brace swallows the next class declaration and its members into `Invoice`, leaving `LineItem` empty |

## Lossy mappings that still count as parsing

Some imports passed the check but lost information because the earlier document model had nowhere to put it. They are listed here so the new parser does not mistake them for working features.

- Thick links (`==>`) import as plain solid links: edges have no stroke width.
- Class cardinalities are merged into the middle label (`1 places *`) instead of sitting at the two ends.
- Sequence arrow kinds collapse onto three message types; `-x` and `--x` lose the cross, `->` (no head) gets an open head.
- `style`, `classDef`, `class`, `linkStyle` and `click` are skipped, so Mermaid colours and links are lost.
- `[[...]]` imports as the `predefined` (subroutine) shape; the architecture sample means a queue.
- A frame's `contains` lists every node mentioned inside it, nested subgraphs included, and a node mentioned in two subgraphs ends up in both. Mermaid places each node in one subgraph.
- Sequence `box` colour words are kept in the title (`box Aqua Backend` would be titled "Aqua Backend"); `rgb(...)` is stripped.
