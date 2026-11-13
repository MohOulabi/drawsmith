import type * as React from 'react';
import { Icon, type IconProps } from './icon';

/** The copy icon: copy. */
export function CopyIcon(props: IconProps): React.JSX.Element {
  return (
    <Icon {...props}>
      <path d='M6.7 6.7H16.3V16.3H6.7Z' />
      <path d='M13.3 6.7V3.7H3.7V13.3H6.7' />
    </Icon>
  );
}
