import type * as React from 'react';
import { Icon, type IconProps } from './icon';

/** The align-bottom icon: align bottom edges. */
export function AlignBottomIcon(props: IconProps): React.JSX.Element {
  return (
    <Icon {...props}>
      <path d='M3 16.3H17' />
      <path d='M5.3 4.3H8.7V13.7H5.3ZM11.3 8.3H14.7V13.7H11.3Z' />
    </Icon>
  );
}
