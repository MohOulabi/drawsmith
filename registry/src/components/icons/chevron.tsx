import type * as React from 'react';
import { Icon, type IconProps } from './icon';

/** The chevron icon: forward, or a submenu. It points the other way in a right-to-left page. */
export function ChevronIcon(props: IconProps): React.JSX.Element {
  return (
    <Icon {...props} mirror>
      <path d='M7.7 5L12.7 10L7.7 15' />
    </Icon>
  );
}
