import type * as React from 'react';
import { Icon, type IconProps } from './icon';

/** The magnet icon: things pulled into line as they are dragged. */
export function MagnetIcon(props: IconProps): React.JSX.Element {
  return (
    <Icon {...props}>
      <path d='M4.5 3.7V10A5.5 5.5 0 0 0 15.5 10V3.7H12.3V10A2.3 2.3 0 0 1 7.7 10V3.7ZM4.5 6.9H7.7M12.3 6.9H15.5' />
    </Icon>
  );
}
