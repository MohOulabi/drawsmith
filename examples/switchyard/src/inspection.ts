import type { Scene, SceneElement, SceneTransform } from '@drawsmith/core/svg';
import { type RefObject, useLayoutEffect, useMemo, useState } from 'react';
import { railway } from './graph';

type Bounds = Scene['viewBox'];
type Size = { width: number; height: number };
type FramedScene = Scene & { overview?: Bounds };

// Fit the overview whenever possible. Otherwise move just far enough to
// keep the active card in frame while retaining context on both sides.
export function inspectionBounds(
  full: Bounds,
  card: Bounds,
  size: Size
): Bounds {
  const zoom = card.w < 205 ? 1 : 0.92;
  function frame(
    start: number,
    length: number,
    pos: number,
    span: number,
    pixels: number
  ) {
    const margin = 16;
    const extent = Math.min(length, Math.max(span + 2 * margin, pixels / zoom));
    const center = start + (length - extent) / 2;
    const origin = Math.max(
      pos + span + margin - extent,
      Math.min(center, pos - margin)
    );
    return [Math.max(start, Math.min(start + length - extent, origin)), extent];
  }
  const [x, w] = frame(full.x, full.w, card.x, card.w, size.width);
  const [y, h] = frame(full.y, full.h, card.y, card.h, size.height);
  return { x, y, w, h };
}

export function overview(scene: FramedScene): Scene {
  if (!scene.overview) return scene;
  // A folded list stays mounted during animation. Exclude its contents
  // from a shared SVG, just as we exclude the inspection crop.
  function visible(elements: SceneElement[]): SceneElement[] {
    return elements
      .filter(el => el.type !== 'g' || el.className !== 'folded-items')
      .map(el =>
        el.type === 'g' ? { ...el, children: visible(el.children) } : el
      );
  }
  return {
    ...scene,
    viewBox: scene.overview,
    items: scene.items.map(item => ({
      ...item,
      elements: visible(item.elements),
    })),
  };
}

export function useInspection(
  canvas: RefObject<HTMLElement | null>,
  selected: string
) {
  const [size, setSize] = useState<Size>();
  useLayoutEffect(() => {
    if (!canvas.current) return;
    const observer = new ResizeObserver(([entry]) =>
      setSize(entry.contentRect)
    );
    observer.observe(canvas.current);
    return () => observer.disconnect();
  }, [canvas]);
  return useMemo<SceneTransform>(() => {
    if (!selected || !size) return railway;
    return (base, context): FramedScene => {
      const scene = railway(base, context);
      const card = context.geometry.nodes.find(n => n.id === selected);
      return card
        ? {
            ...scene,
            overview: scene.viewBox,
            viewBox: inspectionBounds(scene.viewBox, card, size),
          }
        : scene;
    };
  }, [selected, size]);
}
