import type * as React from 'react';
import { Icon, type IconProps } from './icon';

/** The corner icon: corner radius. */
export function CornerIcon(props: IconProps): React.JSX.Element {
  return (
    <Icon {...props}>
      <path d='M3.7 16.3V9.7A6 6 0 0 1 9.7 3.7H16.3' />
      <path d='M3.7 3.7H5.3M3.7 3.7V5.3' strokeWidth='1' />
    </Icon>
  );
}
