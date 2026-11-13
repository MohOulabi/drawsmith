import type * as React from 'react';
import { Icon, type IconProps } from './icon';

/** The close icon: close. */
export function CloseIcon(props: IconProps): React.JSX.Element {
  return (
    <Icon {...props}>
      <path d='M5 5L15 15M15 5L5 15' />
    </Icon>
  );
}
