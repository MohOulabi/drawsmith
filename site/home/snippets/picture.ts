import { renderSvg, type Scene } from '@drawsmith/core/svg';
import type { Theme } from '@drawsmith/core/theme';
import { renderPng } from '@drawsmith/export/browser';

export async function pictureOf(
  scene: Scene,
  theme: Theme,
  colors: 'light' | 'dark'
): Promise<{ svg: string; png: Blob }> {
  const svg = renderSvg(scene, { colors, theme });
  const png = await renderPng(svg, { colors, scale: 2, theme });
  return { svg, png };
}
