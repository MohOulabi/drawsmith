import type * as React from 'react';
import { Icon, type IconProps } from './icon';

/** The layers icon: layers. */
export function LayersIcon(props: IconProps): React.JSX.Element {
  return (
    <Icon {...props}>
      <path d='M10 3.2L17.2 7L10 10.8L2.8 7Z' />
      <path d='M2.8 10.6L10 14.4L17.2 10.6' />
    </Icon>
  );
}
