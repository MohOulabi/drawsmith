import type * as React from 'react';
import { Icon, type IconProps } from './icon';

/** The text icon: the text tool. */
export function TextIcon(props: IconProps): React.JSX.Element {
  return (
    <Icon {...props}>
      <path d='M4.2 5.7V3.7H15.8V5.7M10 3.7V16.3M7.5 16.3H12.5' />
    </Icon>
  );
}
