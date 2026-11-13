import type * as React from 'react';
import { Icon, type IconProps } from './icon';

/** The note icon: a note to the reader. */
export function NoteIcon(props: IconProps): React.JSX.Element {
  return (
    <Icon {...props}>
      <path d='M16.7 10A6.7 6.7 0 1 1 3.3 10A6.7 6.7 0 1 1 16.7 10Z' />
      <path d='M10 8.8V14M10 5.8V7.2' />
    </Icon>
  );
}
