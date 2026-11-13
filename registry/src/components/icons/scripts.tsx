import type * as React from 'react';
import { Icon, type IconProps } from './icon';

/** The scripts icon: scripts and languages. */
export function ScriptsIcon(props: IconProps): React.JSX.Element {
  return (
    <Icon {...props}>
      <path d='M2.5 15.5L6 4.5L9.5 15.5M3.8 11.5H8.2' />
      <path d='M17.5 8.5C17.5 11 15.8 12.5 13.5 12.5C11.8 12.5 11 11.6 11 10.6' />
      <path d='M14 5.2H15.4V6.6H14Z' />
    </Icon>
  );
}
