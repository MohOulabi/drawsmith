'use client';

// What the sections share: the document the first screen's editor holds,
// which the export section draws and downloads, and whether the reader
// asked for less motion.

import type { DiagramDoc } from '@drawsmith/core';
import * as React from 'react';

let heroDoc: DiagramDoc | null = null;
const listeners = new Set<() => void>();

/** Hands on the document the first screen's editor holds now. */
export function setHeroDoc(doc: DiagramDoc | null): void {
  if (doc === heroDoc) return;
  heroDoc = doc;
  for (const l of listeners) l();
}

/** The document the first screen's editor holds, or null before it has
 *  one. */
export function useHeroDoc(): DiagramDoc | null {
  return React.useSyncExternalStore(
    l => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => heroDoc,
    () => null
  );
}

const NARROW = '(max-width: 760px)';

/** Whether the page is as narrow as a phone, kept up to date. */
export function useNarrow(): boolean {
  return React.useSyncExternalStore(
    l => {
      const q = window.matchMedia(NARROW);
      q.addEventListener('change', l);
      return () => q.removeEventListener('change', l);
    },
    () => window.matchMedia(NARROW).matches,
    () => false
  );
}

const REDUCE = '(prefers-reduced-motion: reduce)';

/** Whether the reader prefers reduced motion, kept up to date. */
export function useReducedMotion(): boolean {
  return React.useSyncExternalStore(
    l => {
      const q = window.matchMedia(REDUCE);
      q.addEventListener('change', l);
      return () => q.removeEventListener('change', l);
    },
    () => window.matchMedia(REDUCE).matches,
    () => false
  );
}

/** True once the element has come within `margin` of the view, and from
 *  then on: what loads a section's heavier parts. */
export function useNear(
  ref: React.RefObject<Element | null>,
  margin = '600px'
): boolean {
  const [near, setNear] = React.useState(false);
  React.useEffect(() => {
    const el = ref.current;
    if (!el || near) return;
    if (typeof IntersectionObserver === 'undefined') {
      setNear(true);
      return;
    }
    const io = new IntersectionObserver(
      entries => {
        if (entries.some(e => e.isIntersecting)) setNear(true);
      },
      { rootMargin: margin }
    );
    io.observe(el);
    return () => io.disconnect();
  }, [ref, margin, near]);
  return near;
}

/** A module loaded once `wanted` turns true, kept from then on: null until
 *  it has loaded. */
export function useModule<T>(
  load: () => Promise<T>,
  wanted: boolean
): T | null {
  const [made, setMade] = React.useState<T | null>(null);
  React.useEffect(() => {
    if (!wanted || made) return;
    let live = true;
    void load().then(m => {
      if (live) setMade(() => m);
    });
    return () => {
      live = false;
    };
  }, [load, wanted, made]);
  return made;
}
