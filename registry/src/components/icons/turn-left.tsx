import type * as React from 'react';
import { Icon, type IconProps } from './icon';

/** The turn left icon: a quarter turn against the clock. It never turns
 *  round in a right-to-left page: the way a shape turns has no reading
 *  direction. */
export function TurnLeftIcon(props: IconProps): React.JSX.Element {
  return (
    <Icon {...props}>
      <path d='M4.5 6.2V10.5H8.8' />
      <path d='M4.9 10.1A6 6 0 1 1 7 15.6' />
    </Icon>
  );
}
