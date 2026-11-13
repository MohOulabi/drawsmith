import type * as React from 'react';
import { Icon, type IconProps } from './icon';

/** The text-right icon: text set to the right. */
export function TextRightIcon(props: IconProps): React.JSX.Element {
  return (
    <Icon {...props}>
      <path d='M3.5 5H16.5M8.5 8.7H16.5M3.5 12.4H16.5M10 16.1H16.5' />
    </Icon>
  );
}
