'use client';

import * as React from 'react';

/** The host action Mod+F is bound to in the default keys: find an element
 *  by its words. */
export const FIND_ACTION = 'find';

/** A find field in the page, as a list offers it to the shell. */
export interface FindField {
  /** Moves focus to the field, its text selected. */
  focus(): void;
}

/**
 * What the shell gives a list with a find field: the list offers its
 * field while it is in the page, so Mod+F from anywhere in the shell
 * opens the lists column if it is shut and moves focus there; and says
 * when a find ends (Escape in the field), so the column goes back as it
 * was. With no field offered, Mod+F is left to the browser.
 */
export interface FindHost {
  /** Offers a field; gives back what takes the offer back. */
  offer(field: FindField): () => void;
  /** A find in the offered field has ended. */
  ended(): void;
}

/** The shell's `FindHost`, or null outside a shell. */
export const FindHostContext: React.Context<FindHost | null> =
  React.createContext<FindHost | null>(null);
