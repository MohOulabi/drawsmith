import type * as React from 'react';
import { Icon, type IconProps } from './icon';

/** The external icon: opens somewhere else. */
export function ExternalIcon(props: IconProps): React.JSX.Element {
  return (
    <Icon {...props}>
      <path d='M8.3 4.2H4.2V15.8H15.8V11.7' />
      <path d='M11 3.7H16.3V9M16.3 3.7L9.2 10.8' />
    </Icon>
  );
}
