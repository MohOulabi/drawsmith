import type * as React from 'react';
import { Icon, type IconProps } from './icon';

/** The stop icon: the end of a run. */
export function StopIcon(props: IconProps): React.JSX.Element {
  return (
    <Icon {...props}>
      <path d='M10 2.8A7.2 7.2 0 1 1 9.99 2.8Z' />
      <path d='M7.4 7.4H12.6V12.6H7.4Z' fill='currentColor' stroke='none' />
    </Icon>
  );
}
