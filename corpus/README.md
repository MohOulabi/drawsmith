# Test corpus

The shared test input for Drawsmith: diagrams written the way people and models actually write them, as Mermaid, as PlantUML and as Drawsmith JSON. Schema validation, the Mermaid import and its every-prefix test, writing Mermaid back out, the text measurement checks, the drawing gallery and the determinism checks all read it.

Realism and variety matter more than count. The diagrams use real service names, real schemas and real protocols, and they cover the syntax that breaks importers: nested subgraphs, edges between subgraphs, fragments, every relation type, Arabic and mixed-direction text, very long labels, and the messy output models produce.

## Layout

```
corpus/
  manifest.json          one entry per file: kind, counts, detail, tags, source, licence, expect
  mermaid/<kind>/*.mmd   hand-written Mermaid (flowchart, sequence, class, er, state, mindmap, timeline, architecture, requirement, c4, journey, kanban)
  mermaid/messy/*.mmd    deliberately messy model-style input
  mermaid/unsupported/*.mmd  Mermaid of types that are recognised but not read yet
  plantuml/<kind>/*.puml hand-written PlantUML, one folder per type read
  json/<kind>/*.json     hand-written Drawsmith JSON documents (format version 1)
  json/tree/*.json       hand-written documents laid out as trees (work breakdown, fault, decision and ancestor trees)
  json/regions/*.json    hand-written documents with regions: a mind map, a sequence diagram or a stack inside a larger canvas
  json/templates/*.json  an opening diagram and starter templates
  stress/*               generated large files (do not edit by hand)
  scripts/generate-stress.ts   deterministic generator for stress/
  scripts/manifest-format.ts   manifest types and the formatter the generator uses
```

The architecture sample (`mermaid/flowchart/architecture.mmd`) is the first manifest entry and the reference case: four subgraphs in flow order, parallel edges and edge labels, and the first diagram to look at after a change to layout. `json/flowchart/architecture.json` is the same diagram as Drawsmith JSON.

Every JSON file is a valid version 1 document as it stands: `validateDoc` accepts it and `coerceDoc` returns it unchanged, with nothing to report. The schema and coercion tests, the text checks and the drawing scripts in `packages/core` read these folders by relative path.

## The manifest

`manifest.json` has one entry per file. Its fields:

| Field | Meaning |
| --- | --- |
| `id` | a stable name for the file |
| `path` | where the file is, relative to `corpus/` |
| `format` | `mermaid`, `plantuml` or `json` |
| `kind` | the diagram type: the PlantUML type for a PlantUML file (`sequence`, `class`, `activity`, `state`, `component`, `deployment`, `usecase`, `er`, `mindmap`, `wbs`), the Mermaid type for a Mermaid file (`flowchart`, `sequence`, `class`, `er`, `state`, `mindmap`, `timeline`, `architecture`, `requirement`, `c4`, `journey`, `kanban`, and `gantt`, `pie` and `venn` for the unsupported ones), the document's `kind` for a JSON file |
| `nodes`, `edges`, `groups` | what the file holds, counted as the rules below say; `groups` absent means none |
| `detail` | finer checks where counts alone would miss a wrong import (see below) |
| `tags` | what the file exercises, for finding files |
| `description` | the diagram in a sentence |
| `source`, `licence` | where it came from and its licence |
| `expect` | what the file is held to (see below) |
| `generated` | true for files written by `scripts/generate-stress.ts` |

`expect` says what the tests hold the file to:

- `import`: `fromMermaid` reads the Mermaid file into a valid document of the entry's `kind` (an `architecture` file into a `network` document, a `timeline` or `requirement` file into a `free` one, a `c4` file into one with no kind, a `journey` file into a `free` one, a `kanban` file into a `free` one), with the entry's counts and `detail`.
- `import`, for a PlantUML file: `fromPlantUML` reads it into a valid document whose `notation` names the entry's `kind`, with the entry's counts and `detail`.
- `unsupported`: the Mermaid type is recognised but not read yet; `fromMermaid` reports it as unsupported. The files in `mermaid/unsupported` are in this state.
- `valid`: the JSON file is a valid document as it stands.

`packages/core/src/plantuml/corpus.test.ts` holds every PlantUML entry to its `expect`, its counts and its `detail`, and checks that the clean files (all but a model's reply) read with no line skipped. `packages/core/src/mermaid/corpus.test.ts` holds every other entry to its `expect` and its counts ("every manifest entry"), and checks each type's `detail` and that the clean files read with no warning about their syntax. `src/mermaid/write/round-trip.test.ts` writes every file that imports back out as Mermaid and reads it again; the C4 files are written back as C4 by `src/mermaid/write/c4.test.ts`.

`detail` holds:

- `labels`: node id to the label the import must show.
- `members` (class): rows per class, fields and methods together, keyed by class name.
- `fragments`, `notes` (sequence): how many of each.
- `activations` (sequence): one `{on, from, to}` per bar, with inclusive 0-based message indices. An explicit `activate X` starts at the message before it, where Mermaid draws its top.

## Counting rules

Counts describe the diagram as its author meant it, and are what the document holds.

| Kind | nodes | edges | groups |
| --- | --- | --- | --- |
| sequence | participants and actors | messages | participant boxes |
| every other kind | every node, notes included | every edge, an invisible `~~~` link and the dashed edge tying a note to what it is about included | every group, whether drawn as a frame or not |

For a PlantUML activity diagram the nodes are every step: start, stop, actions, decisions, fork and join bars, connectors and notes; the edges are every line of the flow and the dashed lines tying notes; the groups are the swimlanes and partitions. For a state diagram the nodes are the states, the pseudo-states (choice, fork, join), the notes, and one `[*]` start and one end per scope, where a scope is the diagram, a composite state, or a concurrent region after `--`. A composite state is a group, not a node. For a PlantUML work breakdown the nodes are every item and the edges the lines from each item to its parent. For a mind map the nodes include the root, and the edges are the parent to child links. For a class diagram a namespace is a group.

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

Every diagram was written for this corpus by the project's author and is MIT licensed with the repository. Nothing was adapted from third-party projects. People named in `json/org/engineering-org.json` are fictional; there is no company-internal or personal data.

## Files

| File | Kind | Exercises | Source | Licence | Expect |
| --- | --- | --- | --- | --- | --- |
| mermaid/flowchart/architecture.mmd | flowchart | the architecture sample: four subgraphs in flow order, parallel edges, two edge labels, a dotted return edge | own | MIT | import |
| mermaid/flowchart/ci-cd-pipeline.mmd | flowchart | subgraphs with their own `direction`, thick and dotted links, `classDef`, `class`, `style`, `linkStyle`, two labelled edges between the same pair | own | MIT | import |
| mermaid/flowchart/checkout-flow.mmd | flowchart | top to bottom with many decisions, pipe labels, loops back to earlier steps, mixed shapes | own | MIT | import |
| mermaid/flowchart/k8s-cluster.mmd | flowchart | subgraphs nested four deep, edges from subgraphs, a node mentioned in two nested subgraphs | own | MIT | import |
| mermaid/flowchart/data-pipeline.mmd | flowchart | `graph` keyword, `&` fan-in and fan-out, labelled chains, open links | own | MIT | import |
| mermaid/flowchart/long-labels-incident.mmd | flowchart | paragraph-length node and edge labels, `<br/>` line breaks, quoted labels | own | MIT | import |
| mermaid/flowchart/document-approval-shapes.mmd | flowchart | every classic node shape and every link style | own | MIT | import |
| mermaid/flowchart/ml-training-bt.mmd | flowchart | bottom to top direction | own | MIT | import |
| mermaid/flowchart/microservices-mesh.mmd | flowchart | subgraph-to-subgraph edges, quoted subgraph titles, an event loop | own | MIT | import |
| mermaid/flowchart/rtl-financing-request.mmd | flowchart | Arabic labels throughout, right to left | own | MIT | import |
| mermaid/flowchart/mixed-ar-en-release.mmd | flowchart | Arabic and English in the same label (bidi), emoji | own | MIT | import |
| mermaid/flowchart/cjk-emoji-release.mmd | flowchart | Chinese, Japanese, Korean and emoji labels | own | MIT | import |
| mermaid/flowchart/mermaid11-shape-syntax.mmd | flowchart | Mermaid 11 `node@{ shape: ..., label: ... }` | own | MIT | import |
| mermaid/flowchart/class-shorthand-styling.mmd | flowchart | `:::class` after a label and on a bare id | own | MIT | import |
| mermaid/flowchart/asymmetric-and-double-circle.mmd | flowchart | `>flag]` and `(((double circle)))` shapes | own | MIT | import |
| mermaid/flowchart/self-loop-polling.mmd | flowchart | self-loops | own | MIT | import |
| mermaid/flowchart/edge-ids-and-invisible-links.mmd | flowchart | Mermaid 11 edge ids, edge animation statements, `~~~` | own | MIT | import |
| mermaid/flowchart/markdown-strings.mmd | flowchart | multi-line Markdown strings, `#quot;` entity codes | own | MIT | import |
| mermaid/messy/model-reply-fenced.mmd | flowchart | a chat reply with prose around a fenced block; quotes inside an unquoted label | own | MIT | import |
| mermaid/messy/stray-prose-lines.mmd | flowchart | prose lines mixed into the body, no fence | own | MIT | import |
| mermaid/messy/mixed-case-keywords.mmd | flowchart | `Graph`, `Subgraph`, `END`, `STYLE`, `ClassDef` | own | MIT | import |
| mermaid/messy/truncated-stream.mmd | flowchart | input cut off mid-label, as a stream looks | own | MIT | import |
| mermaid/messy/unclosed-subgraph.mmd | flowchart | two subgraphs never closed | own | MIT | import |
| mermaid/messy/semicolons-and-comments.mmd | flowchart | front matter, `%%` comments, `;` separators, no spaces around links | own | MIT | import |
| mermaid/messy/er-lines-under-flowchart.mmd | flowchart | ER syntax under a flowchart header (a common model slip) | own | MIT | import |
| mermaid/messy/sequence-with-explanations.mmd | sequence | prose lines containing `->` inside a sequence | own | MIT | import |
| mermaid/messy/class-unclosed-brace.mmd | class | a class block never closed | own | MIT | import |
| mermaid/sequence/checkout-payment.mmd | sequence | actors, aliases, alt/else, opt, notes over two participants, explicit activations, self-messages, async arrows, autonumber | own | MIT | import |
| mermaid/sequence/oauth-pkce.mmd | sequence | OAuth PKCE, loop, opt, long message labels with URLs | own | MIT | import |
| mermaid/sequence/realtime-chat.mmd | sequence | par/and, critical/option, break, `--x` | own | MIT | import |
| mermaid/sequence/travel-booking-saga.mmd | sequence | rect, a loop nested in alt/else, notes, activations | own | MIT | import |
| mermaid/sequence/activation-shorthand.mmd | sequence | `+`/`-` activation shorthand on arrows, nested activations | own | MIT | import |
| mermaid/sequence/ci-runner-lifecycle.mmd | sequence | box (with and without colour), create participant, destroy | own | MIT | import |
| mermaid/sequence/rtl-instant-transfer.mmd | sequence | Arabic participants and messages, alt/else, activation | own | MIT | import |
| mermaid/class/ecommerce-domain.mmd | class | compartments, enumeration and interface stereotypes, cardinalities, `<\ | --`, `<\ | ..`, `*--`, `o--`, `-->`, `..>`, `--`, `..`, colon members | own | MIT | import |
| mermaid/class/notification-channels.mmd | class | abstract class, visibility markers, `--\ | >`, `..\ | >`, `--*`, `--o`, `<--`, `<..` | own | MIT | import |
| mermaid/class/library-lending.mmd | class | cardinality on every relation, notes | own | MIT | import |
| mermaid/class/generics-lollipop-self.mmd | class | generics `~T~`, namespace, lollipop `()--`, self-association | own | MIT | import |
| mermaid/er/saas-billing.mmd | er | every crow's foot end, PK, FK, UK, attribute comments | own | MIT | import |
| mermaid/er/clinic-appointments.mmd | er | entities before relationships, zero-or-one to zero-or-one | own | MIT | import |
| mermaid/er/blog-cms-aliases.mmd | er | entity aliases, composite keys, self-relation, non-identifying `..` | own | MIT | import |
| mermaid/state/order-lifecycle.mmd | state | start and end, composite, choice, multi-line note | own | MIT | import |
| mermaid/state/tcp-connection.mmd | state | dense cycles, labelled transitions, left to right | own | MIT | import |
| mermaid/state/media-player-concurrent.mmd | state | concurrent regions, fork and join, `state "..." as X` | own | MIT | import |
| mermaid/mindmap/product-launch.mmd | mindmap | three levels, an icon line | own | MIT | import |
| mermaid/mindmap/platform-engineering-shapes.mmd | mindmap | every mind map node shape | own | MIT | import |
| mermaid/mindmap/rtl-ramadan-campaign.mmd | mindmap | Arabic throughout | own | MIT | import |
| plantuml/sequence/grocery-checkout.puml | sequence | every participant kind, aliases, a colour, `++` and `--` on messages, `return`, alt/else, loop, opt, a divider, a delay, autonumber | own | MIT | import |
| plantuml/sequence/sign-in-mfa.puml | sequence | boxes with colours, `group` with a guard, critical, par/else, break, `**` and `!!`, a multi-line note over two, `ref over` | own | MIT | import |
| plantuml/sequence/model-reply.puml | sequence | a model's reply with prose round a fence: `!include`, `!theme`, skinparam lines and a block, an incoming `[->`, a coloured arrow, a prose line inside | own | MIT | import |
| plantuml/class/library-catalogue.puml | class | packages with an alias, a quoted class with generics, abstract, enum, `extends`, `{static}` and `{abstract}`, a separator, cardinalities with a reading mark, a member line, a note on a class and a named note, skinparam colours | own | MIT | import |
| plantuml/class/payment-gateway.puml | class | every class kind word (interface, abstract, annotation, struct, enum, exception) and every relation end, a coloured line | own | MIT | import |
| plantuml/activity/refund-request.puml | activity | if, elseif and else with a stop in a branch, a coloured action, while with a labelled arrow, a fork of three, a multi-line note, repeat with `backward` | own | MIT | import |
| plantuml/activity/warehouse-lanes.puml | activity | swimlanes with a colour, switch with a detached case, a partition, a dashed coloured arrow with words, split, a connector, `kill` | own | MIT | import |
| plantuml/state/parcel-locker.puml | state | start and end, a composite with a long name holding a choice, descriptions, a colour, a one-line and a multi-line note | own | MIT | import |
| plantuml/state/video-call.puml | state | three concurrent regions split by `--` and `\|\|`, nested composites, `[H]`, fork and join, `<<start>>` and `<<end>>` states, a direction on a line | own | MIT | import |
| plantuml/component/ride-hailing.puml | component | components written in every way, an interface, a package and a node holding others, a database, a queue, a cloud, a socket line `-(`, a stereotype, colours, a note | own | MIT | import |
| plantuml/deployment/web-shop-hosting.puml | deployment | nested nodes, artifacts, a database, storage, a queue, a file, a folder, a frame and a card, left to right, a coloured line | own | MIT | import |
| plantuml/usecase/clinic-booking.puml | usecase | actors written three ways, a business actor, a system boundary, use cases written four ways, `<<include>>` and `<<extend>>`, inline use cases and actors, a generalisation, a named note | own | MIT | import |
| plantuml/er/school-timetable.puml | er | `entity` blocks with aliases, `<<PK>>`, `<<FK>>` and `<<UK>>`, separators, mandatory fields, an entity with no block, every crow's foot, a dotted line, a colour, a note | own | MIT | import |
| plantuml/er/model-reply.puml | er | a model's reply with prose round the diagram, a `!define`, a plain arrow among crow's feet, a prose line inside | own | MIT | import |
| plantuml/mindmap/eid-campaign.puml | mindmap | three levels, a coloured branch, `_` words with no box, words over two lines, `left side` and minus marks | own | MIT | import |
| plantuml/mindmap/markdown-style.puml | mindmap | single marks indented the Markdown way | own | MIT | import |
| plantuml/wbs/office-move.puml | wbs | four levels, a coloured branch, `<` and `>` sides, words with no box, a skinparam fill | own | MIT | import |
| mermaid/unsupported/gantt.mmd | gantt | a Gantt chart: sections, `after` dependencies, a milestone | own | MIT | unsupported |
| mermaid/unsupported/pie.mmd | pie | a pie chart with `showData` and a title | own | MIT | unsupported |
| mermaid/unsupported/venn.mmd | venn | a `venn-beta` diagram: three sets, two unions | own | MIT | unsupported |
| mermaid/architecture/aws-serverless.mmd | architecture | `architecture-beta` with group, icons and edge ports | own | MIT | import |
| mermaid/timeline/social-media-history.mmd | timeline | The history of social media platforms in three sections, periods with one to two events and a title | own | MIT | import |
| mermaid/timeline/product-releases.mmd | timeline | Release history of a billing platform with no sections: each period has a colour of its own | own | MIT | import |
| mermaid/timeline/launch-day-agenda.mmd | timeline | A launch day run of show as timeline TD: times such as 10:30, a line break, periods before the first section and a period with no events | own | MIT | import |
| mermaid/timeline/messy-reply-with-prose.mmd | timeline | A model's reply with prose round the fence, an accTitle line, an event line with no period before it and a comment in the middle | own | MIT | import |
| mermaid/requirement/braking-system.mmd | requirement | Brake system requirements: three requirements derived from one, two elements that satisfy and verify them | own | MIT | import |
| mermaid/requirement/every-construct.mmd | requirement | Payment service requirements using every requirement kind and every relation verb, reverse arrows, quoted names, Markdown text, classDef, class, ::: and style | own | MIT | import |
| mermaid/requirement/model-reply.mmd | requirement | A model's reply with a login requirement diagram inside a fence: an unknown field, an unknown risk value and verb, and endpoints never declared | own | MIT | import |
| mermaid/c4/library-context.mmd | c4 | `C4Context`: persons, systems, a database and an external queue in an enterprise boundary, every relation form | own | MIT | import |
| mermaid/c4/shop-containers.mmd | c4 | `C4Container`: every container and system form, nested boundaries, named arguments, a link, tags and style calls | own | MIT | import |
| mermaid/c4/login-dynamic.mmd | c4 | `C4Dynamic` in a chat reply with prose round it: every component form, `RelIndex`, a typo and an unclosed last relation | own | MIT | import |
| mermaid/c4/bank-deployment.mmd | c4 | `C4Deployment`: nested deployment nodes with types and descriptions, `Node`, `Node_L` and `Node_R` | own | MIT | import |
| mermaid/c4/ticket-components.mmd | c4 | `C4Component`: every component form in a container boundary, with the containers, person and system round it | own | MIT | import |
| mermaid/journey/working-day.mmd | journey | a working day in two sections: tasks with scores from 1 to 5 and one or two actors each, and a title | own | MIT | import |
| mermaid/journey/customer-onboarding.mmd | journey | opening a savings account in three sections, with scores from 1 to 5 and up to two actors on each task | own | MIT | import |
| mermaid/journey/every-construct.mmd | journey | a team offsite: front matter title, tasks before the first section, tasks with no actors, three actors, a line break, an entity code, a comment and an `accTitle` line | own | MIT | import |
| mermaid/journey/messy-reply-with-prose.mmd | journey | a model's reply with prose round the fence: scores that are words, 9, 0 and 3.5, a task with no score, an empty score, a line with no task name and a comment in the middle | own | MIT | import |
| mermaid/kanban/sprint-board.mmd | kanban | A sprint board of four columns and eight cards with no metadata | own | MIT | import |
| mermaid/kanban/support-tickets.mmd | kanban | A support board with tickets, assignees and every priority, ticket links from the front matter and an empty column | own | MIT | import |
| mermaid/kanban/every-construct.mmd | kanban | Every construct: bare and bracketed nodes, no id, a repeated id, every delimiter, metadata over several lines, the label key, keys a card cannot hold and a card nested under a card | own | MIT | import |
| mermaid/kanban/messy-reply-with-prose.mmd | kanban | A model's reply with prose round the fence, a metadata block and a label never closed, and a line indented less than the first column | own | MIT | import |
| json/flowchart/architecture.json | flowchart | the architecture sample as model-style JSON: semantic ids, a group per tier, icons, no positions | own | MIT | valid |
| json/flowchart/saved-employee-onboarding.json | flowchart | as an editor saves it: positions, nested groups not drawn as frames, ports, a waypoint, fill, grid | own | MIT | valid |
| json/flowchart/saved-hidden-elements.json | flowchart | a hidden node and a hidden edge | own | MIT | valid |
| json/sequence/password-login-mfa.json | sequence | lifelines, typed messages, fragment with a branch, activation bar, note, self-message | own | MIT | valid |
| json/class/event-sourcing.json | class | compartments, stereotypes, inheritance, realization, composition, dependency | own | MIT | valid |
| json/er/saas-billing.json | er | table nodes with a compartment of PK/FK rows, cardinality labels | own | MIT | valid |
| json/state/order-lifecycle.json | state | state machine with the built-in shapes: circle, final, diamond, note, and a group for the composite | own | MIT | valid |
| json/mindmap/product-launch.json | mindmap | radial layout, icon | own | MIT | valid |
| json/org/engineering-org.json | org | four-level tree, two-line labels, a dotted-line report | own | MIT | valid |
| json/org/rtl-municipality-org.json | org | Arabic org chart with saved right-to-left positions and ports | own | MIT | valid |
| json/org/product-org.json | org | a tree by default: names and titles on two lines | own | MIT | valid |
| json/org/rtl-ministry-org.json | org | Arabic org chart laid out as a tree right to left, a dotted line | own | MIT | valid |
| json/tree/website-wbs.json | free | work breakdown structure as a tree, one branch framed | own | MIT | valid |
| json/tree/server-outage-fault-tree.json | free | fault tree with existing shapes standing in for gates | own | MIT | valid |
| json/tree/vendor-decision-tree.json | flowchart | decision tree left to right with labelled edges | own | MIT | valid |
| json/tree/ancestor-chart.json | free | binary ancestor chart, four generations, left to right | own | MIT | valid |
| json/tree/matrix-team.json | org | a tree with a second parent, which the tree layout routes round it | own | MIT | valid |
| json/network/branch-office.json | network | icons, VLANs as groups, dual uplinks | own | MIT | valid |
| json/network/aws-three-tier.json | network | region, VPC and zones as nested groups, an edge from a group | own | MIT | valid |
| json/templates/sample.json | free | an opening diagram: a small flowchart above a four-participant sequence, with positions | own | MIT | valid |
| json/templates/flowchart.json | flowchart | order entry with the ANSI flowchart shapes, two decisions and loops back | own | MIT | valid |
| json/templates/dependency.json | flowchart | service dependency map: web app, gateway, services, stores and an external API | own | MIT | valid |
| json/templates/network.json | network | small network with icons: a user, firewall, router, switch, web, app and database servers, and a CDN | own | MIT | valid |
| json/templates/uml.json | class | UML class starter: an abstract class, two subclasses and an owner | own | MIT | valid |
| json/templates/erd.json | er | ERD starter: users, orders and order items as tables | own | MIT | valid |
| json/templates/usecase.json | free | use case starter: two actors and five use cases | own | MIT | valid |
| json/templates/activity.json | flowchart | activity diagram starter: start, decision, fork and join bars, final node | own | MIT | valid |
| json/templates/component.json | free | component diagram starter: components joined through lollipop and socket interfaces | own | MIT | valid |
| json/templates/deployment.json | free | deployment diagram starter: four servers as cubes and the components deployed on them | own | MIT | valid |
| json/templates/c4.json | free | C4 container starter: a person and four containers, each with a stereotype, its technology and a description | own | MIT | valid |
| json/templates/swimlane.json | flowchart | swimlane starter: three lanes as groups with bounds, members placed inside them | own | MIT | valid |
| json/templates/journey.json | flowchart | customer journey starter: four stages, the touchpoint at each and how the customer feels, placed by hand | own | MIT | valid |
| json/regions/mind-map-beside-flowchart.json | free | a mind map region beside placed flowchart steps, its origin stored, a line from a step to the map's root | own | MIT | valid |
| json/regions/sequence-beside-flowchart.json | free | a sequence region beside placed flowchart steps, a line from a decision into a lifeline | own | MIT | valid |
| json/regions/stack-inside-tree.json | free | a stack inside a tree, laid out as one box of the tree, no positions | own | MIT | valid |
| json/regions/regions-joined.json | free | a mind map region and a sequence region joined by a line between their members | own | MIT | valid |
| json/regions/region-inside-frame.json | free | a mind map region inside a drawn frame beside a placed note | own | MIT | valid |
| stress/erd-300.mmd | er | 300 tables, hubs, modules, self-references | generated | MIT | import |
| stress/erd-300.json | er | the same 300 tables as JSON | generated | MIT | valid |
| stress/services-2000.mmd | flowchart | 2,000 nodes in 42 subgraphs, hubs, long tail, cycles | generated | MIT | import |
| stress/services-2000.json | flowchart | the same service graph as JSON with a group per subgraph | generated | MIT | valid |
| stress/deps-5000.json | flowchart | 5,000 packages in layers, 25 scope groups, very popular hubs, cycles | generated | MIT | valid |
| stress/fan-out-300.mmd | flowchart | one node with 300 out-edges | generated | MIT | import |
| stress/fan-out-300.json | flowchart | the same fan-out as JSON | generated | MIT | valid |
| stress/long-chain-800.mmd | flowchart | an 800-node chain | generated | MIT | import |
| stress/long-chain-800.json | flowchart | the same chain as JSON | generated | MIT | valid |
| stress/cycles-claims-150.mmd | flowchart | 150 steps with many back-edges and skip edges, edge labels | generated | MIT | import |
| stress/cycles-claims-150.json | flowchart | the same workflow as JSON | generated | MIT | valid |
