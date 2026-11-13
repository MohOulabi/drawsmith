import type * as React from 'react';
import { Icon, type IconProps } from './icon';

/** The play icon: run. */
export function PlayIcon(props: IconProps): React.JSX.Element {
  return (
    <Icon {...props}>
      <path d='M6.3 4.2L15.5 10L6.3 15.8Z' />
    </Icon>
  );
}
