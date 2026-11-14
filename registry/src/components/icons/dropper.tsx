import type * as React from 'react';
import { Icon, type IconProps } from './icon';

/** The dropper icon: take a colour from what is on the screen. */
export function DropperIcon(props: IconProps): React.JSX.Element {
  return (
    <Icon {...props}>
      <path d='M10.8 6.6L13.4 9.2L6.2 16.4H3.6V13.8Z' />
      <path d='M9.4 5.2L14.8 10.6' />
      <path d='M11.6 7.4L14 5A1.95 1.95 0 0 1 16.8 7.8L14.4 10.2' />
    </Icon>
  );
}
