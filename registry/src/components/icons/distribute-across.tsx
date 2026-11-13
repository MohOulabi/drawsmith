import type * as React from 'react';
import { Icon, type IconProps } from './icon';

/** The distribute-across icon: equal gaps from side to side. */
export function DistributeAcrossIcon(props: IconProps): React.JSX.Element {
  return (
    <Icon {...props}>
      <path d='M3.7 3V17M16.3 3V17' />
      <path d='M7.8 6.3H12.2V13.7H7.8Z' />
    </Icon>
  );
}
