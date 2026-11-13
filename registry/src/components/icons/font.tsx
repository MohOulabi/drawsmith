import type * as React from 'react';
import { Icon, type IconProps } from './icon';

/** The font icon: type. */
export function FontIcon(props: IconProps): React.JSX.Element {
  return (
    <Icon {...props}>
      <path d='M3.2 16.3L8 3.7L12.8 16.3M5 11.7H11' />
      <path d='M14.4 16.3V9.2M14.4 12.6H17.2' />
    </Icon>
  );
}
