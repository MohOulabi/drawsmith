import type * as React from 'react';
import { Icon, type IconProps } from './icon';

/** The align-middle icon: align middles. */
export function AlignMiddleIcon(props: IconProps): React.JSX.Element {
  return (
    <Icon {...props}>
      <path d='M3 10H17' />
      <path d='M5.3 4.3H8.7V15.7H5.3ZM11.3 6.8H14.7V13.2H11.3Z' />
    </Icon>
  );
}
