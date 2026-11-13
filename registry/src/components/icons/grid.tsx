import type * as React from 'react';
import { Icon, type IconProps } from './icon';

/** The grid icon: the grid and snapping to it. */
export function GridIcon(props: IconProps): React.JSX.Element {
  return (
    <Icon {...props}>
      <path d='M3.7 3.7H16.3V16.3H3.7ZM3.7 10H16.3M10 3.7V16.3' />
    </Icon>
  );
}
