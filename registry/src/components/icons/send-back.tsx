import type * as React from 'react';
import { Icon, type IconProps } from './icon';

/** The send-back icon: send to back. */
export function SendBackIcon(props: IconProps): React.JSX.Element {
  return (
    <Icon {...props}>
      <path d='M7.7 2.7H17.3V12.3H7.7Z' strokeWidth='1' />
      <path d='M2.7 6.7H13.3V17.3H2.7Z' />
    </Icon>
  );
}
