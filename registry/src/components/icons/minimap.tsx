import type * as React from 'react';
import { Icon, type IconProps } from './icon';

/** The minimap icon: the minimap. */
export function MinimapIcon(props: IconProps): React.JSX.Element {
  return (
    <Icon {...props}>
      <path d='M2.7 4.7H17.3V15.3H2.7Z' />
      <path d='M5.7 7.7H11.3V12.3H5.7Z' />
    </Icon>
  );
}
