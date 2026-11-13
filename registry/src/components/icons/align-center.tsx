import type * as React from 'react';
import { Icon, type IconProps } from './icon';

/** The align-center icon: align centres. */
export function AlignCenterIcon(props: IconProps): React.JSX.Element {
  return (
    <Icon {...props}>
      <path d='M10 3V17' />
      <path d='M4.3 5.3H15.7V8.7H4.3ZM6.8 11.3H13.2V14.7H6.8Z' />
    </Icon>
  );
}
