import type * as React from 'react';
import { Icon, type IconProps } from './icon';

/** The unlock icon: not locked. */
export function UnlockIcon(props: IconProps): React.JSX.Element {
  return (
    <Icon {...props}>
      <path d='M4.7 9.2H15.3V17H4.7Z' />
      <path d='M7.2 9.2V6.3A2.8 2.8 0 0 1 12.8 5.6' />
    </Icon>
  );
}
