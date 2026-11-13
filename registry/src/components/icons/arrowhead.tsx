import type * as React from 'react';
import { Icon, type IconProps } from './icon';

/** The arrowhead icon: arrowheads. */
export function ArrowheadIcon(props: IconProps): React.JSX.Element {
  return (
    <Icon {...props}>
      <path d='M2.8 10H12' />
      <path d='M11.6 6.2L17.2 10L11.6 13.8Z' fill='currentColor' />
    </Icon>
  );
}
