import type * as React from 'react';
import { Icon, type IconProps } from './icon';

/** The export icon: export. */
export function ExportIcon(props: IconProps): React.JSX.Element {
  return (
    <Icon {...props}>
      <path d='M10 12.5V2.8M6.7 6.1L10 2.8L13.3 6.1' />
      <path d='M4.2 9.5V16.8H15.8V9.5' />
    </Icon>
  );
}
