import type * as React from 'react';
import { Icon, type IconProps } from './icon';

/** The text-center icon: text centred. */
export function TextCenterIcon(props: IconProps): React.JSX.Element {
  return (
    <Icon {...props}>
      <path d='M3.5 5H16.5M6.5 8.7H13.5M3.5 12.4H16.5M7.3 16.1H12.7' />
    </Icon>
  );
}
