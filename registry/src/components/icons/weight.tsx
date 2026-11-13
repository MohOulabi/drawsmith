import type * as React from 'react';
import { Icon, type IconProps } from './icon';

/** The weight icon: line weight. */
export function WeightIcon(props: IconProps): React.JSX.Element {
  return (
    <Icon {...props}>
      <path d='M3 5H17' strokeWidth='1' />
      <path d='M3 9.6H17' strokeWidth='1.4' />
      <path d='M3 14.6H17' strokeWidth='2.4' />
    </Icon>
  );
}
