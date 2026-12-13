import type {
  SceneElement,
  SceneGradient,
  SceneGroup,
  ScenePath,
  SceneText,
} from '@drawsmith/core/svg';

export const INK = '#16141c';
export const CREAM = '#fff9ec';

export function path(
  d: string,
  fill = 'none',
  stroke = 'none',
  strokeWidth = 1,
  opacity = 1
): ScenePath {
  return {
    type: 'path',
    d,
    fill,
    stroke,
    strokeWidth,
    opacity,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
  };
}

type Paint = [fill: string, stroke?: string, width?: number, opacity?: number];

export function circle(x: number, y: number, r: number, ...paint: Paint) {
  const arc = `a${r} ${r} 0 1 0`;
  return path(`M${x - r} ${y}${arc} ${2 * r} 0${arc} ${-2 * r} 0Z`, ...paint);
}

export function box(
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  ...paint: Paint
) {
  const dx = w - 2 * r;
  const dy = h - 2 * r;
  return path(
    `M${x + r} ${y}h${dx}q${r} 0 ${r} ${r}v${dy}q0 ${r} -${r} ${r}h-${dx}q-${r} 0 -${r} -${r}v-${dy}q0 -${r} ${r} -${r}Z`,
    ...paint
  );
}

export function text(
  x: number,
  y: number,
  value: string,
  fontSize: number,
  fill = INK,
  fontWeight = 700,
  textAnchor: SceneText['textAnchor'] = 'middle',
  mono = false
): SceneText {
  return {
    type: 'text',
    x,
    y,
    text: value,
    fontSize,
    fill,
    fontWeight,
    textAnchor,
    ...(mono ? { fontFamily: 'Cascadia Mono, monospace' } : {}),
  };
}

export function gradient(
  id: string,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  start: string,
  end: string
): SceneGradient {
  return {
    type: 'linearGradient',
    id,
    gradientUnits: 'userSpaceOnUse',
    x1,
    y1,
    x2,
    y2,
    children: [
      { type: 'stop', offset: 0, stopColor: start },
      { type: 'stop', offset: 1, stopColor: end },
    ],
  };
}

export function group(
  transform: string,
  ...children: (SceneElement | SceneElement[])[]
): SceneGroup {
  return { type: 'g', transform, children: children.flat() };
}
