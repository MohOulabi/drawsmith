# Atlas

A live map of a platform's services, for the team that runs them. It is a viewer, not an editor: you look things up, follow calls and see what is wrong.

- Forty-seven services, stores and queues in frames by team or by zone. They are written as plain data and turned into a document in code.
- Each card shows its owner and a live figure with a sparkline. The figures come from stand-in data that changes every two seconds.
- Line weight shows traffic. The eight busiest calls flow. A call into something slow is amber, and a call into something failing is red.
- Search with `/`. Click a service to see its owner, who is on call, what it calls, what calls it and its recent incidents. Each link moves the map to that service.
- Blast radius fades everything that would keep working if the picked service failed.
- Three views: by team, by zone, and only what is unhealthy with its neighbours. Cards move to their new places when you switch.
- Export the map as SVG or PNG, live figures included.
- Light and dark, a keyboard path through every control, and a written description of the map for screen readers.

## Run it

From the root of the repository:

```sh
bun install
bun run build                       # the example imports the packages' built files
bun run --cwd examples/atlas dev    # http://localhost:3174
```

`bun run --cwd examples/atlas test` runs its unit tests.

## How it is made

| File | What it does |
| --- | --- |
| `src/data/system.ts` | The services, teams, zones and calls, as plain data. |
| `src/data/health.ts` | The stand-in health feed: a reading per service per tick, with incidents on a loop. |
| `src/data/graph.ts` | Who calls whom, and the blast radius. |
| `src/map/document.ts` | The data turned into a document for each view. |
| `src/map/layout.ts` | The layout: each frame in columns by call depth, then the frames packed in rows to fit a wide screen. |
| `src/map/shapes.ts` | The card shapes, with one, three or six blocks down the left edge for a service, a store or a queue. |
| `src/map/theme.ts` | Colours for both modes, sizes, and how each mark looks. |
| `src/map/marks.ts` | Health, flow, the picked service and the blast radius, as marks. |
| `src/map/card.tsx` | The live figure and sparkline drawn on each card. |
| `src/map/views.ts` | Each view laid out once ahead of time, so switching moves cards to places already known. |
| `src/map/export.ts` | SVG and PNG export, with the live figures added to the picture. |
| `src/app.tsx` | The page: the rail, the map, the zoom controls, the details and the overview. |
| `src/styles.css` | The whole look, in plain CSS. |
