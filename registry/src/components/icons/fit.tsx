import type * as React from 'react';
import { Icon, type IconProps } from './icon';

/** The fit icon: fit to view. */
export function FitIcon(props: IconProps): React.JSX.Element {
  return (
    <Icon {...props}>
      <path d='M3.2 7.5V3.2H7.5M12.5 3.2H16.8V7.5M16.8 12.5V16.8H12.5M7.5 16.8H3.2V12.5' />
    </Icon>
  );
}
