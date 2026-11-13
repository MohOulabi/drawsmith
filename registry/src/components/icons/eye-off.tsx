import type * as React from 'react';
import { Icon, type IconProps } from './icon';

/** The eye-off icon: hidden. */
export function EyeOffIcon(props: IconProps): React.JSX.Element {
  return (
    <Icon {...props}>
      <path d='M2.2 10L6 5.6H14L17.8 10L14 14.4H6Z' />
      <path d='M3.5 16.5L16.5 3.5' />
    </Icon>
  );
}
