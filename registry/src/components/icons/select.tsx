import type * as React from 'react';
import { Icon, type IconProps } from './icon';

/** The select icon: the select tool. */
export function SelectIcon(props: IconProps): React.JSX.Element {
  return (
    <Icon {...props}>
      <path d='M5 3.5L15 9.3L10.4 10.4L8.3 15Z' />
    </Icon>
  );
}
