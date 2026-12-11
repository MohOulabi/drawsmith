import type * as React from 'react';
import { Icon, type IconProps } from './icon';

/** The flip down icon: a shape and its mirror image above and below a
 *  level line. */
export function FlipDownIcon(props: IconProps): React.JSX.Element {
  return (
    <Icon {...props}>
      <path d='M3 12h2M8 12h2M13 12h2M18 12h2' />
      <path d='M6 9 18 3v6Z' />
      <path d='M6 15l12 6v-6Z' />
    </Icon>
  );
}
