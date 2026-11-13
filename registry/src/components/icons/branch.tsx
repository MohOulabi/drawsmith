import type * as React from 'react';
import { Icon, type IconProps } from './icon';

/** The branch icon: a way that splits in two, such as a condition. */
export function BranchIcon(props: IconProps): React.JSX.Element {
  return (
    <Icon {...props} mirror>
      <path d='M2.5 10H7.5L11.5 5.5H17.5M7.5 10L11.5 14.5H17.5' />
    </Icon>
  );
}
