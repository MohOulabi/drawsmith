import type * as React from 'react';
import { Icon, type IconProps } from './icon';

/** The minus icon: remove, or zoom out. */
export function MinusIcon(props: IconProps): React.JSX.Element {
  return (
    <Icon {...props}>
      <path d='M4 10H16' />
    </Icon>
  );
}
