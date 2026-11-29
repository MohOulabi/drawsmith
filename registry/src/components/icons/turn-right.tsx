import type * as React from 'react';
import { Icon, type IconProps } from './icon';

/** The turn right icon: a quarter turn with the clock. It never turns
 *  round in a right-to-left page: the way a shape turns has no reading
 *  direction. */
export function TurnRightIcon(props: IconProps): React.JSX.Element {
  return (
    <Icon {...props}>
      <path d='M15.5 6.2V10.5H11.2' />
      <path d='M15.1 10.1A6 6 0 1 0 13 15.6' />
    </Icon>
  );
}
