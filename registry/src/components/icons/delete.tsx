import type * as React from 'react';
import { Icon, type IconProps } from './icon';

/** The delete icon: delete. */
export function DeleteIcon(props: IconProps): React.JSX.Element {
  return (
    <Icon {...props}>
      <path d='M3.3 5.3H16.7M7.7 5.3V3.3H12.3V5.3M5 5.3L5.8 16.7H14.2L15 5.3' />
    </Icon>
  );
}
