import type * as React from 'react';
import { Icon, type IconProps } from './icon';

/** The send-backward icon: send backward one step. */
export function SendBackwardIcon(props: IconProps): React.JSX.Element {
  return (
    <Icon {...props}>
      <path d='M5.7 2.7H14.3V10.3H5.7Z' />
      <path d='M6.5 13.8L10 17.3L13.5 13.8' />
    </Icon>
  );
}
