import type * as React from 'react';
import { Icon, type IconProps } from './icon';

/** The separate icon: two lines that come apart before they arrive. */
export function SeparateIcon(props: IconProps): React.JSX.Element {
  return (
    <Icon {...props}>
      <path d='M3 4.5H17M3 15.5H17' />
      <path d='M14.4 2L17 4.5L14.4 7M14.4 13L17 15.5L14.4 18' />
      <path d='M10 8.5V11.5' />
    </Icon>
  );
}
