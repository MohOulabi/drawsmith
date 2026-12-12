import { svgElementToString } from '@drawsmith/core/svg';
import type { ShapeOption } from '@drawsmith/react/edit';
import type * as React from 'react';
import { cn } from '@/lib/utils';

/** What `ShapePreview` takes. */
export interface ShapePreviewProps {
  shape: ShapeOption;
  /** The widest it is drawn, in pixels. Default 24. */
  size?: number;
  className?: string;
}

/**
 * A shape as the palette shows it: the node it adds, drawn by the engine
 * at its default size and scaled down whole by the viewBox, so its corners
 * shrink in proportion and the picture is always the node a press adds.
 * Its lines keep the node's weight at any size (`vector-effect`), in the
 * text colour; its body is left open on whatever ground it sits on.
 */
export function ShapePreview({
  shape,
  size = 24,
  className,
}: ShapePreviewProps): React.JSX.Element {
  const { w, h, viewBox, elements } = shape.preview;
  // A wide shape fills the width; a tall one is held to a little less, so
  // a column of previews reads as one row of equals.
  const scale = Math.min(size / w, (size * 0.8) / h);
  return (
    <svg
      data-slot='shape-preview'
      data-shape={shape.name}
      viewBox={viewBox}
      width={Math.max(4, Math.round(w * scale * 10) / 10)}
      height={Math.max(4, Math.round(h * scale * 10) / 10)}
      overflow='visible'
      aria-hidden='true'
      focusable='false'
      className={cn(
        'block shrink-0 overflow-visible',
        '[&_*]:[vector-effect:non-scaling-stroke]',
        "[&_[fill='var(--drawsmith-surface)']]:fill-transparent",
        className
      )}
      // The engine's own writer, which escapes any text a part draws.
      // biome-ignore lint/security/noDangerouslySetInnerHtml: see above
      dangerouslySetInnerHTML={{
        __html: elements.map(el => svgElementToString(el)).join(''),
      }}
    />
  );
}
