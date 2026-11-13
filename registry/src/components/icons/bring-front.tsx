import type * as React from 'react';
import { Icon, type IconProps } from './icon';

/** The bring-front icon: bring to front. */
export function BringFrontIcon(props: IconProps): React.JSX.Element {
  return (
    <Icon {...props}>
      <path d='M2.7 7.7V17.3H12.3' strokeWidth='1' />
      <path d='M6.7 2.7H17.3V13.3H6.7Z' fill='currentColor' />
    </Icon>
  );
}
