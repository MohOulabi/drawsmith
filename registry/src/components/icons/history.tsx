import type * as React from 'react';
import { Icon, type IconProps } from './icon';

/** The history icon: history. */
export function HistoryIcon(props: IconProps): React.JSX.Element {
  return (
    <Icon {...props}>
      <path d='M3.3 10A6.7 6.7 0 1 0 5.3 5.2' />
      <path d='M3.3 2.8V7.2H7.7' />
      <path d='M10 6.3V10.4L12.7 12' />
    </Icon>
  );
}
