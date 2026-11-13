import type * as React from 'react';
import { Icon, type IconProps } from './icon';

/** The tidy icon: boxes put into rows and columns. */
export function TidyIcon(props: IconProps): React.JSX.Element {
  return (
    <Icon {...props}>
      <path d='M3.7 3.7H8.3V8.3H3.7ZM11.7 3.7H16.3V8.3H11.7ZM3.7 11.7H8.3V16.3H3.7ZM11.7 11.7H16.3V16.3H11.7Z' />
    </Icon>
  );
}
