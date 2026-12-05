/* What the root's writing of text that arrives reports. */

import type { StreamState } from '@drawsmith/dom/stream';
import { useSyncExternalStore } from 'react';
import { STREAM_IDLE } from '../parts/stream';
import { useRootContext } from './context';

const IDLE = (): StreamState => STREAM_IDLE;

/**
 * The state of the newest writing of the `EditorRoot` around it: text
 * given as `source` while `streaming` is true. `streaming` is true while
 * a writing is open (with `status` `loading` until text that holds a
 * diagram has come), `ended` says how the last one ended, `added` counts
 * what it wrote that is still there and `newest` is the element it wrote
 * last. It has no way to stop a writing: that is the action
 * `stopStreaming`, through `useAction`. Re-renders only when the state
 * changes.
 */
export function useStreaming(): StreamState {
  const { streaming } = useRootContext('useStreaming');
  return useSyncExternalStore(streaming.subscribe, streaming.getState, IDLE);
}
