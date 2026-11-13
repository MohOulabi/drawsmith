import type * as React from 'react';
import { Icon, type IconProps } from './icon';

/** The panel icon: a side panel. It points the other way in a right-to-left page. */
export function PanelIcon(props: IconProps): React.JSX.Element {
  return (
    <Icon {...props} mirror>
      <path d='M2.7 3.7H17.3V16.3H2.7ZM7.7 3.7V16.3' />
    </Icon>
  );
}
