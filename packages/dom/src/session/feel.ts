// How the editor feels in the hand: every distance, size and timing a
// pointer, a finger or the view works by, in one record. Distances and
// sizes are in screen pixels, the same at every zoom; times are in
// milliseconds. A host gives some of it (`EditorBaseOptions.feel`) and
// the rest is `DEFAULT_FEEL`.

/** When a connection point is shown on a node: under the pointer
 *  (`hover`), on the one selected node (`selected`), both
 *  (`hover-and-selected`), or never (`never`, when lines are drawn with
 *  the connect tool from a node's body alone). */
export type ConnectPointsShown =
  | 'hover'
  | 'selected'
  | 'hover-and-selected'
  | 'never';

/** What the selection rectangle selects when it is let go: nodes it
 *  touches and lines and frames wholly inside it (`touch-nodes`),
 *  everything wholly inside it (`inside`), or everything it touches
 *  (`touch`). Alt held as it is let go turns `touch` into `inside` and
 *  either of the others into `touch`. */
export type MarqueeRule = 'touch-nodes' | 'inside' | 'touch';

/** Every distance, size and timing of the hand, with nothing left out.
 *  A size and the area a press finds it in are said here together, so
 *  what is drawn and what can be pressed cannot disagree. */
export interface Feel {
  /** When a press becomes a drag. */
  readonly drag: {
    /** How far a mouse or pen moves first, so a click stays a click. */
    readonly after: number;
    /** How far a finger moves first: a finger rolls a little as it lands
     *  and lifts. */
    readonly afterTouch: number;
  };
  /** What a finger needs that a mouse does not. */
  readonly touch: {
    /** The least side of the area a finger finds a handle or a
     *  connection point in. */
    readonly hit: number;
    /** How much larger handles and points are drawn after a finger was
     *  last used, since a finger hides what it aims at. */
    readonly scale: number;
    /** How long a finger rests in place before it is a long press, in
     *  place of the right button. */
    readonly longPress: number;
    /** How soon a second tap must follow the first to make a double
     *  tap. */
    readonly doubleTap: number;
    /** How near the first tap the second must land to make a double
     *  tap. */
    readonly doubleTapReach: number;
    /** How far above a finger a shape dragged in by touch is held, so
     *  the finger does not hide where it lands. */
    readonly lift: number;
  };
  /** What the pointer shows as it rests. */
  readonly hover: {
    /** An outline round the element under the pointer. */
    readonly outline: boolean;
    /** A few words near the pointer over a selected line's end or
     *  bend. */
    readonly hint: boolean;
    /** How far from a thin line the pointer still counts as over it. */
    readonly reach: number;
  };
  /** Connection points, and the handles at the ends of a selected
   *  line. */
  readonly connect: {
    /** Which nodes show their connection points. */
    readonly show: ConnectPointsShown;
    /** The size a point and an end handle are drawn at. */
    readonly size: number;
    /** The side of the area a press finds a point or an end handle in. */
    readonly hit: number;
    /** How far outside its node a point stands. */
    readonly offset: number;
    /** How near a dragged end comes to a point to snap to it. */
    readonly reach: number;
    /** How near the side of its own node an end slides along it. */
    readonly slide: number;
  };
  /** The handles that resize a box. */
  readonly resize: {
    /** The side a handle is drawn at. */
    readonly size: number;
    /** The side of the area a press finds a handle in. */
    readonly hit: number;
    /** How far outside the box a handle's middle stands. */
    readonly offset: number;
  };
  /** The handle that turns a node. */
  readonly rotate: {
    /** The size the handle is drawn at. */
    readonly size: number;
    /** The side of the area a press finds it in. */
    readonly hit: number;
    /** How far beyond the node's top right corner it stands. */
    readonly offset: number;
    /** The same after a finger was last used: further, so its area
     *  leaves the corner's resize handle room. */
    readonly offsetTouch: number;
    /** How near a quarter turn, in degrees, an angle is pulled onto it. */
    readonly pull: number;
    /** The same for a finger. */
    readonly pullTouch: number;
    /** The step Shift turns by, in degrees. */
    readonly step: number;
  };
  /** The handles a diagram kind shows by its things. */
  readonly handle: {
    /** The size a handle is drawn at. */
    readonly size: number;
    /** The side of the area a press finds a handle in. */
    readonly hit: number;
  };
  /** The handles that bend a selected line. */
  readonly bend: {
    /** The size a bend's handle is drawn at. */
    readonly size: number;
    /** The size of the smaller handle at the middle of a segment. */
    readonly middle: number;
    /** The side of the area a press finds either in. */
    readonly hit: number;
  };
  /** Dragging the middle label of a line. */
  readonly label: {
    /** How near the line, or its automatic spot, a label snaps back. */
    readonly snap: number;
    /** How far off its line a label may go, in its own heights. */
    readonly limit: number;
  };
  /** The selection rectangle drawn by a drag on empty canvas. */
  readonly marquee: {
    /** What it selects. */
    readonly rule: MarqueeRule;
  };
  /** Moving things. */
  readonly move: {
    /** How far outside its frame a member is dragged before it leaves
     *  the frame. */
    readonly leave: number;
    /** How far the bar that marks where a kind's move stops reaches each
     *  side of the stop. */
    readonly stop: number;
  };
  /** The view. */
  readonly view: {
    /** The least zoom. */
    readonly minZoom: number;
    /** The greatest zoom. */
    readonly maxZoom: number;
    /** Room round the whole diagram when the view fits it. */
    readonly fitPadding: number;
    /** Room round what is brought into view: the selection a fit shows,
     *  or what a walk by key reaches. */
    readonly revealPadding: number;
    /** How long the view glides to a fit or a zoom step. */
    readonly glide: number;
  };
  /** What moves on its own. Nothing moves for a reader who prefers
   *  reduced motion, whatever is set here. */
  readonly motion: {
    /** How long things a layout moved take to settle into their new
     *  places. */
    readonly settle: number;
    /** How long the ring where a long press took effect stays. */
    readonly hold: number;
  };
  /** The cursors, as CSS `cursor` values. */
  readonly cursors: {
    /** Over something that can be picked up and dragged. */
    readonly grab: string;
    /** While it is dragged. */
    readonly grabbing: string;
    /** Over a line's label or a bend that can be moved. */
    readonly move: string;
    /** Over the middle of a curved or straight segment, where a press
     *  adds a bend. */
    readonly addBend: string;
    /** Over a connection point, an end handle, or while a line is
     *  drawn. */
    readonly connect: string;
    /** While a shape is placed. */
    readonly place: string;
    /** With the text tool. */
    readonly text: string;
    /** Over the rotate handle, and while turning. */
    readonly rotate: string;
  };
}

/** What a host gives as `feel`: any of `Feel`, each group and each field
 *  optional. What is left out is `DEFAULT_FEEL`'s. */
export type FeelOptions = {
  readonly [G in keyof Feel]?: { readonly [K in keyof Feel[G]]?: Feel[G][K] };
};

/** The cursor over the rotate handle and while turning: a curved arrow,
 *  with `grab` where a drawn cursor is not shown. */
const ROTATE_CURSOR = `url("data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24">' +
    '<g fill="none" stroke-linecap="round" stroke-linejoin="round">' +
    '<path d="M5 13a7 7 0 1 0 2.6-5.4" stroke="#fff" stroke-width="4"/>' +
    '<path d="M3.5 4.5 7.6 7.6 4 11" stroke="#fff" stroke-width="4"/>' +
    '<path d="M5 13a7 7 0 1 0 2.6-5.4" stroke="#000" stroke-width="1.75"/>' +
    '<path d="M3.5 4.5 7.6 7.6 4 11" stroke="#000" stroke-width="1.75"/>' +
    '</g></svg>'
)}") 12 12, grab`;

/** How the editor feels when a host says nothing. */
export const DEFAULT_FEEL: Feel = {
  drag: { after: 4, afterTouch: 10 },
  touch: {
    hit: 44,
    scale: 1.5,
    longPress: 500,
    doubleTap: 300,
    doubleTapReach: 24,
    lift: 48,
  },
  hover: { outline: true, hint: true, reach: 5 },
  connect: {
    show: 'hover-and-selected',
    size: 8,
    hit: 16,
    offset: 20,
    reach: 12,
    slide: 12,
  },
  resize: { size: 8, hit: 16, offset: 4 },
  rotate: {
    size: 10,
    hit: 16,
    offset: 22,
    offsetTouch: 30,
    pull: 3,
    pullTouch: 5,
    step: 15,
  },
  handle: { size: 18, hit: 24 },
  bend: { size: 10, middle: 8, hit: 24 },
  label: { snap: 8, limit: 3 },
  marquee: { rule: 'touch-nodes' },
  move: { leave: 24, stop: 10 },
  view: {
    minZoom: 0.1,
    maxZoom: 8,
    fitPadding: 24,
    revealPadding: 48,
    glide: 200,
  },
  motion: { settle: 320, hold: 600 },
  cursors: {
    grab: 'grab',
    grabbing: 'grabbing',
    move: 'move',
    addBend: 'copy',
    connect: 'crosshair',
    place: 'crosshair',
    text: 'text',
    rotate: ROTATE_CURSOR,
  },
};

/** The most any distance or size may be, in screen pixels, and any time,
 *  in milliseconds: beyond them a handle covers the canvas or a press
 *  never ends. */
const MOST_PIXELS = 400;
const MOST_TIME = 5000;

/** The words a field that takes one of a few may be, by its group. */
const WORDS: Readonly<Record<string, ReadonlySet<string>>> = {
  connect: new Set<ConnectPointsShown>([
    'hover',
    'selected',
    'hover-and-selected',
    'never',
  ]),
  marquee: new Set<MarqueeRule>(['touch-nodes', 'inside', 'touch']),
};

/** The bounds of each number, by its group and field: a number outside
 *  them is brought inside, and one that is not a number is the
 *  default's. */
function bounds(group: string, key: string): readonly [number, number] {
  if (group === 'view') {
    if (key === 'minZoom') return [0.01, 1];
    if (key === 'maxZoom') return [1, 64];
    if (key === 'glide') return [0, MOST_TIME];
    return [0, MOST_PIXELS];
  }
  if (group === 'touch') {
    if (key === 'scale') return [1, 4];
    if (key === 'longPress') return [100, MOST_TIME];
    if (key === 'doubleTap') return [0, MOST_TIME];
  }
  if (group === 'motion') return [0, MOST_TIME];
  if (group === 'rotate') {
    if (key === 'step') return [1, 180];
    if (key === 'pull' || key === 'pullTouch') return [0, 45];
  }
  if (group === 'label' && key === 'limit') return [0, 100];
  return [0, MOST_PIXELS];
}

/** `given` over `DEFAULT_FEEL`: every field filled in, each number kept
 *  within its bounds, an unknown word for which points show or what the
 *  rectangle selects taken as the default's. Nothing given gives
 *  `DEFAULT_FEEL` itself. */
export function resolveFeel(given: FeelOptions | undefined): Feel {
  if (!given) return DEFAULT_FEEL;
  const out: Record<string, Record<string, unknown>> = {};
  for (const [group, base] of Object.entries(DEFAULT_FEEL)) {
    const mine = (given as Record<string, Record<string, unknown> | undefined>)[
      group
    ];
    const fields: Record<string, unknown> = { ...base };
    if (mine)
      for (const [key, value] of Object.entries(mine)) {
        const was = fields[key];
        if (value === undefined || !(key in base)) continue;
        if (typeof was === 'number') {
          if (typeof value !== 'number' || Number.isNaN(value)) continue;
          const [lo, hi] = bounds(group, key);
          fields[key] = Math.min(hi, Math.max(lo, value));
        } else if (typeof was === 'boolean') {
          if (typeof value === 'boolean') fields[key] = value;
        } else if (WORDS[group]) {
          if (typeof value === 'string' && WORDS[group].has(value))
            fields[key] = value;
        } else if (typeof value === 'string' && value !== '') {
          fields[key] = value;
        }
      }
    out[group] = fields;
  }
  return out as unknown as Feel;
}

/** Whether two feels say the same in every field. */
export function sameFeel(a: Feel, b: Feel): boolean {
  if (a === b) return true;
  const x = a as unknown as Record<string, Record<string, unknown>>;
  const y = b as unknown as Record<string, Record<string, unknown>>;
  return Object.keys(x).every(group => {
    const p = x[group] ?? {};
    const q = y[group] ?? {};
    return Object.keys(p).every(key => p[key] === q[key]);
  });
}
