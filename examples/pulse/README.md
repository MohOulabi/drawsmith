# Pulse

Four interactive diagrams in one Vite app. Each uses plain TypeScript and the public entries of `@drawsmith/core`.

From the repository root, run `bun install`, `bun run build`, then `bun run --cwd examples/pulse dev`. Open [Pulse](http://localhost:3175/) and choose a page.

| Page | Try it | Source |
| --- | --- | --- |
| [Branches](http://localhost:3175/?demo=branches) | Rename a topic and rotate the branch colours. | [Mind map](src/garden.ts) · [Controls](src/garden-page.ts) |
| [Sequencer](http://localhost:3175/?demo=sequencer) | Toggle pads, start the loop and change the tempo. | [Kind](src/sequencer.ts) · [Controls](src/sequencer-page.ts) · [Audio](src/audio.ts) |
| [Metro](http://localhost:3175/?demo=metro) | Select Central twice to switch lines. | [Network](src/metro.ts) · [Controls](src/metro-page.ts) |
| [Milestones](http://localhost:3175/?demo=milestones) | Step through the four weeks of a launch. | [Timeline](src/milestones.ts) · [Controls](src/milestones-page.ts) |

The garden starts with a Mermaid mind map. Its layout expects four main branches with two topics on each. The other pages register custom diagram kinds. Each example uses a scene transform to paint the diagram and keeps the node IDs for pointer and keyboard input.

The sequencer stores the pattern in the document. Web Audio reads the active notes one column at a time. Playback starts on a button press and stops when the page is hidden.

Run `bun run test`, `bun run type-check` and `bun run build` in this folder to check the example.
