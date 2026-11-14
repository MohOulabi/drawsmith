import type * as React from 'react';
import { Icon, type IconProps } from './icon';

/** The reverse icon: a line's ends swapped. */
export function ReverseIcon(props: IconProps): React.JSX.Element {
  return (
    <Icon {...props}>
      <path d='M3 7H16M12.6 3.6L16 7L12.6 10.4' />
      <path d='M17 13H4M7.4 9.6L4 13L7.4 16.4' />
    </Icon>
  );
}
