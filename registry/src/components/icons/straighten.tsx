import type * as React from 'react';
import { Icon, type IconProps } from './icon';

/** The straighten icon: a line's bends cleared. */
export function StraightenIcon(props: IconProps): React.JSX.Element {
  return (
    <Icon {...props}>
      <path d='M3.5 16.5L16.5 3.5' />
      <path d='M3.5 10H10V3.5' strokeWidth='1' strokeDasharray='1.6 1.6' />
    </Icon>
  );
}
