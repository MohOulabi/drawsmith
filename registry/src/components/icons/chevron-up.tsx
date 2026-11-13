import type * as React from 'react';
import { Icon, type IconProps } from './icon';

/** The chevron-up icon: more above, in a scrolling list. */
export function ChevronUpIcon(props: IconProps): React.JSX.Element {
  return (
    <Icon {...props}>
      <path d='M5 12.3L10 7.3L15 12.3' />
    </Icon>
  );
}
