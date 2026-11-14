import type * as React from 'react';
import { Icon, type IconProps } from './icon';

/** The pan icon: an open hand, the pan tool. */
export function PanIcon(props: IconProps): React.JSX.Element {
  return (
    <Icon {...props}>
      <path d='M7.6 17.5L4 12.9A1.15 1.15 0 0 1 5.8 11.45L7 12.9V5.8A1.15 1.15 0 0 1 9.3 5.8V4.4A1.15 1.15 0 0 1 11.6 4.4V5.2A1.15 1.15 0 0 1 13.9 5.2V7A1.15 1.15 0 0 1 16.2 7V12.5C16.2 15.3 14.5 17.5 11.6 17.5Z' />
      <path d='M9.3 5.8V10M11.6 5.2V10M13.9 7V10' />
    </Icon>
  );
}
