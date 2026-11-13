import type * as React from 'react';
import { Icon, type IconProps } from './icon';

/** The distribute-down icon: equal gaps from top to bottom. */
export function DistributeDownIcon(props: IconProps): React.JSX.Element {
  return (
    <Icon {...props}>
      <path d='M3 3.7H17M3 16.3H17' />
      <path d='M6.3 7.8H13.7V12.2H6.3Z' />
    </Icon>
  );
}
