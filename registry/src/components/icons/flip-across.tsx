import type * as React from 'react';
import { Icon, type IconProps } from './icon';

/** The flip across icon: a shape and its mirror image either side of an
 *  upright line. It never turns round in a right-to-left page: the way a
 *  shape is mirrored has no reading direction. */
export function FlipAcrossIcon(props: IconProps): React.JSX.Element {
  return (
    <Icon {...props}>
      <path d='M12 3v2M12 8v2M12 13v2M12 18v2' />
      <path d='M9 6 3 18h6Z' />
      <path d='M15 6l6 12h-6Z' />
    </Icon>
  );
}
