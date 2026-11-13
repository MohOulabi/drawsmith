import type * as React from 'react';
import { Icon, type IconProps } from './icon';

/** The more icon: more options. */
export function MoreIcon(props: IconProps): React.JSX.Element {
  return (
    <Icon {...props}>
      <path d='M4 9.2H5.6V10.8H4ZM9.2 9.2H10.8V10.8H9.2ZM14.4 9.2H16V10.8H14.4Z' />
    </Icon>
  );
}
