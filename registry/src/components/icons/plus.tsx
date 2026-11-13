import type * as React from 'react';
import { Icon, type IconProps } from './icon';

/** The plus icon: add, or zoom in. */
export function PlusIcon(props: IconProps): React.JSX.Element {
  return (
    <Icon {...props}>
      <path d='M10 4V16M4 10H16' />
    </Icon>
  );
}
