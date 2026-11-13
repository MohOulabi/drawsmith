import type * as React from 'react';
import { Icon, type IconProps } from './icon';

/** The chevron-down icon: a list that opens below. */
export function ChevronDownIcon(props: IconProps): React.JSX.Element {
  return (
    <Icon {...props}>
      <path d='M5 7.7L10 12.7L15 7.7' />
    </Icon>
  );
}
