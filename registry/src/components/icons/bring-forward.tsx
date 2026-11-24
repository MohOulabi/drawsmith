import type * as React from 'react';
import { Icon, type IconProps } from './icon';

/** The bring-forward icon: bring forward one step. */
export function BringForwardIcon(props: IconProps): React.JSX.Element {
  return (
    <Icon {...props}>
      <path d='M6.5 6.2L10 2.7L13.5 6.2' />
      <path d='M5.7 9.7H14.3V17.3H5.7Z' fill='currentColor' />
    </Icon>
  );
}
