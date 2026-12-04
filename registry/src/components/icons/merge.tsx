import type * as React from 'react';
import { Icon, type IconProps } from './icon';

/** The merge icon: two lines that run into one arrow. */
export function MergeIcon(props: IconProps): React.JSX.Element {
  return (
    <Icon {...props}>
      <path d='M3 4.5H6.5L10.5 10M3 15.5H6.5L10.5 10H17' />
      <path d='M13.6 6.6L17 10L13.6 13.4' />
    </Icon>
  );
}
