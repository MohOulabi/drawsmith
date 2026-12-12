/*
 * Export through the library: the scene on screen, with its marks drawn
 * in by `markScene` and each card's live figure and sparkline added as
 * plain scene records, written by `renderSvg`, and for PNG drawn by the
 * browser through `@drawsmith/export/browser`. The picture holds the
 * map's theme, so it carries its colours with no stylesheet.
 */

import type { Geometry } from '@drawsmith/core';
import { MONO_FONT_SET } from '@drawsmith/core/font-set/mono';
import {
  markScene,
  renderSvg,
  type Scene,
  type SceneElement,
} from '@drawsmith/core/svg';
import { formatReading, type Snapshot } from '../data/health';
import { serviceById } from '../data/system';
import { FIGURE, sparkPath } from './spark';
import { MAP_THEME } from './theme';

export type Mode = 'light' | 'dark';

const STATUS_COLOR = {
  ok: 'var(--drawsmith-emerald)',
  degraded: 'var(--drawsmith-amber)',
  down: 'var(--drawsmith-rose)',
} as const;

/** The scene with each card's figure and sparkline as they stand. */
export function withFigures(
  scene: Scene,
  geometry: Geometry,
  snapshot: Snapshot,
  marks: Readonly<Record<string, string>>
): Scene {
  const boxes = new Map(geometry.nodes.map(b => [b.id, b]));
  return {
    ...scene,
    items: scene.items.map(item => {
      if (item.kind !== 'node' || item.id === undefined) return item;
      const box = boxes.get(item.id);
      const service = serviceById(item.id);
      const reading = snapshot.readings.get(item.id);
      if (!box || !service || !reading) return item;
      const faded = marks[item.id]?.split(' ').includes('dim');
      const color = STATUS_COLOR[reading.status];
      const right = box.x + box.w - FIGURE.right;
      const { w, h, top } = FIGURE.spark;
      const added: SceneElement[] = [
        {
          type: 'text',
          x: right,
          y: box.y + FIGURE.baseline,
          fill: color,
          fontFamily: MAP_THEME.fonts.mono,
          fontSize: 12,
          fontWeight: 600,
          textAnchor: 'end',
          text: formatReading(service, reading.value),
        },
        {
          type: 'path',
          d: sparkPath(reading.history, w, h, right - w, box.y + top),
          fill: 'none',
          stroke: color,
          strokeWidth: 1.25,
          strokeLinejoin: 'round',
          strokeLinecap: 'round',
        },
      ];
      return {
        ...item,
        elements: [
          ...item.elements,
          ...(faded
            ? [{ type: 'g' as const, opacity: 0.3, children: added }]
            : added),
        ] as SceneElement[],
      };
    }),
  };
}

export interface ExportInput {
  scene: Scene;
  geometry: Geometry;
  snapshot: Snapshot;
  marks: Readonly<Record<string, string>>;
  mode: Mode;
  title: string;
  description: string;
}

/** The map as a standalone SVG, as it looks on screen. */
export function mapSvg(input: ExportInput): string {
  const marked = markScene(input.scene, input.marks, MAP_THEME);
  const scene = withFigures(
    marked,
    input.geometry,
    input.snapshot,
    input.marks
  );
  return renderSvg(scene, {
    colors: input.mode,
    theme: MAP_THEME,
    title: input.title,
    description: input.description,
    background: true,
  });
}

/** The same picture as a PNG at twice its size. Loaded on first use, so
 *  the page does not carry the PNG code until someone asks for one. */
export async function mapPng(input: ExportInput): Promise<Blob> {
  const { renderPng } = await import('@drawsmith/export/browser');
  return renderPng(mapSvg(input), {
    colors: input.mode,
    theme: MAP_THEME,
    scale: 2,
    background: true,
    fontSet: MONO_FONT_SET,
  });
}

/** Hands a file to the browser to save. */
export function download(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
