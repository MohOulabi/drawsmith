import type * as React from 'react';
import { Icon, type IconProps } from './icon';

/** The align-right icon: align right edges. */
export function AlignRightIcon(props: IconProps): React.JSX.Element {
  return (
    <Icon {...props}>
      <path d='M16.3 3V17' />
      <path d='M4.3 5.3H13.7V8.7H4.3ZM8.3 11.3H13.7V14.7H8.3Z' />
    </Icon>
  );
}
