import type * as React from 'react';
import { Icon, type IconProps } from './icon';

/** The check icon: done, accepted or chosen. */
export function CheckIcon(props: IconProps): React.JSX.Element {
  return (
    <Icon {...props}>
      <path d='M3.8 10.4L8 14.6L16.2 5.6' />
    </Icon>
  );
}
