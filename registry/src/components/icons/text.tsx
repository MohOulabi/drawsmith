import type * as React from 'react';
import { Icon, type IconProps } from './icon';

/** The text icon: a letter T standing on its baseline, the text tool. */
export function TextIcon(props: IconProps): React.JSX.Element {
  return (
    <Icon {...props}>
      <path d='M5 6V3.7H15V6M10 3.7V14.6M7.6 14.6H12.4' />
      <path d='M3.5 16.8H16.5' />
    </Icon>
  );
}
