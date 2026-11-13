import type * as React from 'react';
import { Icon, type IconProps } from './icon';

/** The import icon: import. */
export function ImportIcon(props: IconProps): React.JSX.Element {
  return (
    <Icon {...props}>
      <path d='M10 2.8V12.5M6.7 9.2L10 12.5L13.3 9.2' />
      <path d='M4.2 9.5V16.8H15.8V9.5' />
    </Icon>
  );
}
