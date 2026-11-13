import type * as React from 'react';
import { Icon, type IconProps } from './icon';

/** The moon icon: the dark theme. */
export function MoonIcon(props: IconProps): React.JSX.Element {
  return (
    <Icon {...props}>
      <path d='M15.8 12.4A6.4 6.4 0 0 1 7.6 4.2A6.4 6.4 0 1 0 15.8 12.4Z' />
    </Icon>
  );
}
