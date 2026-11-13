import type * as React from 'react';
import { Icon, type IconProps } from './icon';

/** The search icon: search and the command palette. */
export function SearchIcon(props: IconProps): React.JSX.Element {
  return (
    <Icon {...props}>
      <path d='M13.3 8.5A4.8 4.8 0 1 1 3.7 8.5A4.8 4.8 0 1 1 13.3 8.5Z' />
      <path d='M12 12L16.8 16.8' />
    </Icon>
  );
}
