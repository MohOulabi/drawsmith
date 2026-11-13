import type * as React from 'react';
import { Icon, type IconProps } from './icon';

/** The align-top icon: align top edges. */
export function AlignTopIcon(props: IconProps): React.JSX.Element {
  return (
    <Icon {...props}>
      <path d='M3 3.7H17' />
      <path d='M5.3 6.3H8.7V15.7H5.3ZM11.3 6.3H14.7V11.7H11.3Z' />
    </Icon>
  );
}
