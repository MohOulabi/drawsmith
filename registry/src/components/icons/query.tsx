import type * as React from 'react';
import { Icon, type IconProps } from './icon';

/** The query icon: something to fix, in place of a colour. */
export function QueryIcon(props: IconProps): React.JSX.Element {
  return (
    <Icon {...props}>
      <path
        d='M10 1.5L18.5 10L10 18.5L1.5 10ZM9 5.6V11H11V5.6ZM9 13V15H11V13Z'
        fill='currentColor'
        fillRule='evenodd'
        stroke='none'
      />
    </Icon>
  );
}
