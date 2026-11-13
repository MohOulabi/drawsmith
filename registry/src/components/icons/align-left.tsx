import type * as React from 'react';
import { Icon, type IconProps } from './icon';

/** The align-left icon: align left edges. */
export function AlignLeftIcon(props: IconProps): React.JSX.Element {
  return (
    <Icon {...props}>
      <path d='M3.7 3V17' />
      <path d='M6.3 5.3H15.7V8.7H6.3ZM6.3 11.3H11.7V14.7H6.3Z' />
    </Icon>
  );
}
