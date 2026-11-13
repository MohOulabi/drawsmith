import type * as React from 'react';
import { Icon, type IconProps } from './icon';

/** The connect-many icon: one box joined to several, one after another. */
export function ConnectManyIcon(props: IconProps): React.JSX.Element {
  return (
    <Icon {...props}>
      <path d='M2.7 7.7H7.3V12.3H2.7ZM12.7 2.7H17.3V7.3H12.7ZM12.7 12.7H17.3V17.3H12.7Z' />
      <path d='M7.3 10H10M10 5V15M10 5H12.7M10 15H12.7' />
    </Icon>
  );
}
