import type * as React from 'react';
import { Icon, type IconProps } from './icon';

/** The pigment icon: colour. */
export function PigmentIcon(props: IconProps): React.JSX.Element {
  return (
    <Icon {...props}>
      <path d='M3.7 3.7H16.3V16.3H3.7Z' />
      <path d='M3.7 16.3L16.3 3.7V16.3Z' fill='currentColor' />
    </Icon>
  );
}
