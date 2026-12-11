import { describe, expect, it } from 'vitest';
import type { DiagramDoc } from '../../model/types';
import { renderDiagram } from '../../render';
import { scopedThemeCss, themeCss } from '../../theme/css';
import {
  MARK_CSS,
  MARK_PIECES,
  type MarkPiece,
  markCss,
  markLook,
  PIECE_PAINT,
} from '../../theme/marks';
import { createTheme, DEFAULT_THEME } from '../../theme/theme';
import { measure } from '../measure/measure';
import { renderSvg } from '../render/render-svg';
import { gridLayout } from '../test-grid';
import { MEASURER, SHAPES } from '../test-setup';
import { buildScene } from './build';
import { markScene } from './marks';
import type { Scene, SceneElement } from './types';

const DOC: DiagramDoc = {
  version: 1,
  nodes: [
    { id: 'a', label: 'Build' },
    { id: 'b', label: 'Store', shape: 'cylinder' },
    { id: 'c', label: 'Ship' },
  ],
  edges: [
    { id: 'ab', from: 'a', to: 'b', label: 'then' },
    { id: 'bc', from: 'b', to: 'c', toHead: 'open' },
  ],
};

const THEME = createTheme({
  marks: {
    running: { color: 'indigo', strokeWidth: 2.5 },
    failed: { color: '#aa2200', dash: true, textColor: 'rose' },
    filled: { fill: 'amber' },
    flowing: { color: 'teal', strokeWidth: 2, dash: true },
    solid: { dash: false },
  },
});

function scene(theme = THEME): Scene {
  const measured = measure(DOC, { shapes: SHAPES, measurer: MEASURER, theme });
  const geometry = gridLayout(DOC, measured.sizes, {});
  return buildScene(DOC, measured, geometry, { shapes: SHAPES, theme });
}

/** Every element of an item, at any depth, with its pieces. */
function pieces(s: Scene, id: string): SceneElement[] {
  const out: SceneElement[] = [];
  const walk = (el: SceneElement) => {
    if (el.type === 'g') el.children.forEach(walk);
    else if (piece(el)) out.push(el);
  };
  for (const item of s.items) if (item.id === id) item.elements.forEach(walk);
  return out;
}

function attr(el: SceneElement, key: string): unknown {
  return (el as unknown as Record<string, unknown>)[key];
}

function piece(el: SceneElement): string | undefined {
  return attr(el, 'data-drawsmith-piece') as string | undefined;
}

describe('marks in a scene', () => {
  it('leave a scene untouched with no marks or no styled word', () => {
    const plain = scene();
    expect(markScene(plain, undefined, THEME)).toBe(plain);
    expect(markScene(plain, { a: 'unknown' }, THEME)).toBe(plain);
    expect(markScene(plain, { a: 'running' }, DEFAULT_THEME)).toBe(plain);
  });

  it('tag the pieces a style reaches, and renderSvg never writes them', () => {
    const plain = scene(DEFAULT_THEME);
    expect(pieces(plain, 'a').map(piece)).toEqual(['outline', 'label']);
    const edge = pieces(plain, 'bc').map(piece);
    expect(edge).toEqual(['line', 'stroke']);
    expect(pieces(plain, 'ab').map(piece)).toEqual([
      'line',
      'solid',
      'caption',
    ]);
    expect(renderSvg(plain)).not.toContain('data-drawsmith-piece');
  });

  it('draw a node mark on its outline, its parts and its label', () => {
    const marked = markScene(scene(), { a: 'running', b: 'failed' }, THEME);
    const [outline, label] = pieces(marked, 'a');
    expect(outline).toMatchObject({
      stroke: 'var(--drawsmith-indigo)',
      strokeWidth: 2.5,
    });
    expect(attr(outline as SceneElement, 'strokeDasharray')).toBeUndefined();
    expect(attr(label as SceneElement, 'fill')).toBe('var(--drawsmith-ink)');
    const b = pieces(marked, 'b');
    for (const el of b.filter(e => /outline|line/.test(piece(e) ?? ''))) {
      expect(attr(el, 'stroke')).toBe('#aa2200');
      expect(attr(el, 'strokeDasharray')).toBe(THEME.edge.dash);
    }
    expect(b.find(e => e.type === 'text')).toMatchObject({
      fill: 'var(--drawsmith-rose)',
    });
  });

  it('draw an edge mark on its line and both kinds of arrowhead, keeping their size', () => {
    const plain = scene();
    const marked = markScene(plain, { ab: 'flowing', bc: 'flowing' }, THEME);
    const [line, head] = pieces(marked, 'ab');
    expect(line).toMatchObject({
      stroke: 'var(--drawsmith-teal)',
      strokeWidth: 2,
      strokeDasharray: THEME.edge.dash,
    });
    expect(head).toMatchObject({
      fill: 'var(--drawsmith-teal)',
      d: (pieces(plain, 'ab')[1] as { d: string }).d,
    });
    const open = pieces(marked, 'bc')[1] as SceneElement;
    expect(attr(open, 'stroke')).toBe('var(--drawsmith-teal)');
    expect(attr(open, 'strokeWidth')).toBe(
      attr(pieces(plain, 'bc')[1] as SceneElement, 'strokeWidth')
    );
    expect(attr(open, 'strokeDasharray')).toBeUndefined();
  });

  it('take several words in the theme order, the later over the earlier', () => {
    const one = markScene(scene(), { a: 'failed running' }, THEME);
    const two = markScene(scene(), { a: 'running failed' }, THEME);
    expect(one).toEqual(two);
    expect(pieces(one, 'a')[0]).toMatchObject({
      stroke: '#aa2200',
      strokeWidth: 2.5,
      strokeDasharray: THEME.edge.dash,
    });
    // `dash: false` takes a dash away.
    const solid = markScene(scene(), { bc: 'flowing solid' }, THEME);
    expect(
      attr(pieces(solid, 'bc')[0] as SceneElement, 'strokeDasharray')
    ).toBeUndefined();
  });

  it('break a dashed line or outline in dots by `dashStyle`, as the document does', () => {
    const theme = createTheme({
      marks: {
        dotted: { dash: true, dashStyle: 'dotted' },
        dashed: { dash: true, dashStyle: 'dashed' },
        dots: { dashStyle: 'dotted' },
      },
    });
    expect(markLook(theme, 'dotted')).toEqual({ dash: theme.edge.dot });
    expect(markLook(theme, 'dashed')).toEqual({ dash: theme.edge.dash });
    // Alone it changes nothing, as on a solid line in a document.
    expect(markLook(theme, 'dots')).toBeUndefined();
    const marked = markScene(
      scene(theme),
      { a: 'dotted', bc: 'dotted' },
      theme
    );
    expect(
      attr(pieces(marked, 'a')[0] as SceneElement, 'strokeDasharray')
    ).toBe(theme.edge.dot);
    expect(
      attr(pieces(marked, 'bc')[0] as SceneElement, 'strokeDasharray')
    ).toBe(theme.edge.dot);
    expect(markCss(theme)).toContain(
      `[data-drawsmith-mark~="dotted"] [data-drawsmith-piece~="line"]{stroke-dasharray:${theme.edge.dot}}`
    );
  });

  it('give a label on a marked fill the ink that reads on it, as a document fill does', () => {
    const marked = markScene(scene(), { a: 'filled', ab: 'filled' }, THEME);
    expect(pieces(marked, 'a')[1]).toMatchObject({
      fill: 'var(--drawsmith-amber-on)',
    });
    // An edge's label sits on its own backing, which a fill never reaches.
    const caption = pieces(marked, 'ab').find(e => e.type === 'text');
    expect(caption).toMatchObject({ fill: 'var(--drawsmith-ink)' });
  });

  it('read a store as it stands', () => {
    const store = { all: () => ({ a: 'filled' }) };
    const marked = markScene(
      scene(),
      store as unknown as Parameters<typeof markScene>[1],
      THEME
    );
    expect(pieces(marked, 'a')[0]).toMatchObject({
      fill: 'var(--drawsmith-amber)',
    });
  });

  it('leave out words and values that cannot be drawn', () => {
    const theme = createTheme({
      marks: {
        'bad word': { color: 'teal' },
        '"><x': { color: 'teal' },
        odd: {
          color: 'var(--x)' as never,
          strokeWidth: -1,
          fill: 'red' as never,
        },
        fine: { color: 'teal' },
      },
    });
    const css = markCss(theme);
    expect(css).not.toContain('bad word');
    expect(css).not.toContain('"><x');
    expect(css).not.toContain('odd');
    expect(css).toContain('[data-drawsmith-mark~="fine"]');
    expect(markLook(theme, 'odd')).toBeUndefined();
  });
});

describe('marks in a stylesheet', () => {
  it('come from the same resolved values as the scene pass', () => {
    // Every rule the stylesheet writes, as word, piece and declarations.
    const rules = new Map<string, Record<string, string>>();
    for (const m of markCss(THEME).matchAll(
      /\[data-drawsmith-mark~="([^"]+)"\] \[data-drawsmith-piece~="([^"]+)"\]\{([^}]*)\}/g
    ))
      rules.set(
        `${m[1]}/${m[2]}`,
        Object.fromEntries(
          (m[3] as string).split(';').map(d => d.split(':') as [string, string])
        )
      );
    expect(rules.size).toBeGreaterThan(0);
    const all = Object.keys(THEME.marks ?? {});
    for (const word of all)
      for (const piece of MARK_PIECES) {
        // One element of each piece, through the scene pass.
        const el = {
          type: 'path',
          d: 'M0,0 L1,1',
          fill: 'F',
          stroke: 'S',
          strokeWidth: 1,
          strokeDasharray: 'D',
          'data-drawsmith-piece': piece,
        } as SceneElement;
        const marked = markScene(
          {
            viewBox: { x: 0, y: 0, w: 1, h: 1 },
            title: '',
            description: '',
            items: [{ kind: 'node', id: 'n', part: 'node', elements: [el] }],
          },
          { n: word },
          THEME
        ).items[0]?.elements[0] as SceneElement;
        const css = rules.get(`${word}/${piece}`) ?? {};
        for (const [key, name] of Object.entries(MARK_CSS)) {
          const set = PIECE_PAINT[piece as MarkPiece].some(([a]) => a === key);
          const fromScene = attr(marked, key);
          if (!set || !(name in css)) {
            // Not styled: the scene keeps what was drawn.
            expect(fromScene).toBe(attr(el, key));
            continue;
          }
          if (css[name] === 'none') expect(fromScene).toBeUndefined();
          else expect(String(fromScene)).toBe(css[name]);
        }
      }
  });

  it('is in a scoped theme and in theme.css only when the theme has marks', () => {
    expect(themeCss(DEFAULT_THEME)).not.toContain('data-drawsmith-mark');
    expect(themeCss(THEME)).toContain(
      '[data-drawsmith-mark~="running"] [data-drawsmith-piece~="outline"]{stroke:var(--drawsmith-indigo);stroke-width:2.5}'
    );
    expect(scopedThemeCss(THEME, '[data-drawsmith-theme="t"]')).toContain(
      '[data-drawsmith-theme="t"] [data-drawsmith-mark~="flowing"] [data-drawsmith-piece~="line"]{stroke:var(--drawsmith-teal);stroke-width:2;stroke-dasharray:4 4}'
    );
  });
});

describe('marks in renderDiagram', () => {
  it('draw a marked picture flat, and the same bytes without marks', async () => {
    const plain = await renderDiagram(DOC, { theme: THEME, colors: 'light' });
    const none = await renderDiagram(DOC, {
      theme: THEME,
      colors: 'light',
      marks: { a: 'nothing-styled' },
    });
    const marked = await renderDiagram(DOC, {
      theme: THEME,
      colors: 'light',
      marks: { a: 'running', ab: 'flowing' },
    });
    if (plain.status !== 'ok' || none.status !== 'ok' || marked.status !== 'ok')
      throw new Error('not drawn');
    expect(none.svg).toBe(plain.svg);
    expect(marked.svg).not.toBe(plain.svg);
    expect(marked.svg).toContain('stroke="var(--drawsmith-indigo)"');
    expect(marked.svg).toContain('stroke-dasharray="4 4"');
    expect(marked.svg).not.toContain('data-drawsmith-mark');
  });
});
