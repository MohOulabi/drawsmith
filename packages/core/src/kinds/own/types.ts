/* The types the library's own kinds are made with. */

import type { DiagramNode } from '../../model/types';
import type { KindLookContext } from '../../svg/measure/kind-look';
import type { AnyKindTypes } from '../kind';
import type { KindLook } from '../look';

/** The types of the library's own kinds: their `look` is given a
 *  `KindLookContext`, so a kind started from one asks it as it is
 *  (`mindMap.look?.(node, ctx)`). They bring no commands and no
 *  `canConnect`, and this entry may not reach the command types, so
 *  those two are as loose as any kind's. */
export type OwnKindTypes = Omit<AnyKindTypes, 'look'> & {
  readonly look: (
    node: DiagramNode,
    ctx: KindLookContext
  ) => KindLook | undefined;
};
