import type * as React from 'react';
import { Icon, type IconProps } from './icon';

/** The redo icon: redo. It points the other way in a right-to-left page. */
export function RedoIcon(props: IconProps): React.JSX.Element {
  return (
    <Icon {...props} mirror>
      <path d='M13 4.2L16.3 7.5L13 10.8' />
      <path d='M16.3 7.5H8A4.3 4.3 0 0 0 8 16.1H12' />
    </Icon>
  );
}
