import type * as React from 'react';
import { Icon, type IconProps } from './icon';

/** The sun icon: the light theme. */
export function SunIcon(props: IconProps): React.JSX.Element {
  return (
    <Icon {...props}>
      <path d='M13 10A3 3 0 1 1 7 10A3 3 0 1 1 13 10Z' />
      <path d='M10 2.5V4.5M10 15.5V17.5M2.5 10H4.5M15.5 10H17.5M4.7 4.7L6.1 6.1M13.9 13.9L15.3 15.3M4.7 15.3L6.1 13.9M13.9 6.1L15.3 4.7' />
    </Icon>
  );
}
