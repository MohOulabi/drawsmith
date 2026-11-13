import type * as React from 'react';
import { Icon, type IconProps } from './icon';

/** The code icon: source text, such as Mermaid. */
export function CodeIcon(props: IconProps): React.JSX.Element {
  return (
    <Icon {...props}>
      <path d='M7.2 5.5L2.7 10L7.2 14.5M12.8 5.5L17.3 10L12.8 14.5' />
    </Icon>
  );
}
