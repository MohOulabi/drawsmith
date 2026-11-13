import type * as React from 'react';
import { Icon, type IconProps } from './icon';

/** The connector icon: the connector tool. */
export function ConnectorIcon(props: IconProps): React.JSX.Element {
  return (
    <Icon {...props}>
      <path d='M2.7 3.7H7.3V8.3H2.7ZM12.7 11.7H17.3V16.3H12.7Z' />
      <path d='M7.3 6H10V14H12.7' />
    </Icon>
  );
}
