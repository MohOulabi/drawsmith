import type * as React from 'react';
import { Icon, type IconProps } from './icon';

/** The eye icon: shown. */
export function EyeIcon(props: IconProps): React.JSX.Element {
  return (
    <Icon {...props}>
      <path d='M2.2 10L6 5.6H14L17.8 10L14 14.4H6Z' />
      <path d='M8.3 8.3H11.7V11.7H8.3Z' />
    </Icon>
  );
}
