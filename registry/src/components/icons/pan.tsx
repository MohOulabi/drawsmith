import type * as React from 'react';
import { Icon, type IconProps } from './icon';

/** The pan icon: the pan tool. */
export function PanIcon(props: IconProps): React.JSX.Element {
  return (
    <Icon {...props}>
      <path d='M10 3V17M3 10H17M7.8 5.2L10 3L12.2 5.2M7.8 14.8L10 17L12.2 14.8M5.2 7.8L3 10L5.2 12.2M14.8 7.8L17 10L14.8 12.2' />
    </Icon>
  );
}
