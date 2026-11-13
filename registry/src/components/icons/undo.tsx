import type * as React from 'react';
import { Icon, type IconProps } from './icon';

/** The undo icon: undo. It points the other way in a right-to-left page. */
export function UndoIcon(props: IconProps): React.JSX.Element {
  return (
    <Icon {...props} mirror>
      <path d='M7 4.2L3.7 7.5L7 10.8' />
      <path d='M3.7 7.5H12A4.3 4.3 0 0 1 12 16.1H8' />
    </Icon>
  );
}
