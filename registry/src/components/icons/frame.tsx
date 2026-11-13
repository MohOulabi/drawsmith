import type * as React from 'react';
import { Icon, type IconProps } from './icon';

/** The frame icon: a group frame. */
export function FrameIcon(props: IconProps): React.JSX.Element {
  return (
    <Icon {...props}>
      <path d='M2.7 3.7H17.3V16.3H2.7Z' />
      <path d='M2.7 7.3H9.3V3.7' />
    </Icon>
  );
}
