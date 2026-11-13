import type * as React from 'react';
import { Icon, type IconProps } from './icon';

/** The link icon: a link. */
export function LinkIcon(props: IconProps): React.JSX.Element {
  return (
    <Icon {...props}>
      <path d='M8.6 11.4L11.4 8.6' />
      <path d='M9.2 6.3L11.2 4.3A3 3 0 0 1 15.7 8.8L13.7 10.8M10.8 13.7L8.8 15.7A3 3 0 0 1 4.3 11.2L6.3 9.2' />
    </Icon>
  );
}
