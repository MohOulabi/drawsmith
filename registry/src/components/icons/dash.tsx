import type * as React from 'react';
import { Icon, type IconProps } from './icon';

/** The dash icon: dashed lines. */
export function DashIcon(props: IconProps): React.JSX.Element {
  return (
    <Icon {...props}>
      <path d='M2.5 10H5.5M8.5 10H11.5M14.5 10H17.5' />
    </Icon>
  );
}
