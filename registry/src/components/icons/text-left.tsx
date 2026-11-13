import type * as React from 'react';
import { Icon, type IconProps } from './icon';

/** The text-left icon: text set to the left. */
export function TextLeftIcon(props: IconProps): React.JSX.Element {
  return (
    <Icon {...props}>
      <path d='M3.5 5H16.5M3.5 8.7H11.5M3.5 12.4H16.5M3.5 16.1H10' />
    </Icon>
  );
}
