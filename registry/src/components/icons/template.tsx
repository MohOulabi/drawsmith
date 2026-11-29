import type * as React from 'react';
import { Icon, type IconProps } from './icon';

/** The template icon: a sheet with two boxes joined on it. */
export function TemplateIcon(props: IconProps): React.JSX.Element {
  return (
    <Icon {...props}>
      <path d='M3.2 3.2H16.8V16.8H3.2Z' />
      <path d='M6 6H10V9H6ZM10 11H14V14H10Z' />
      <path d='M8 9V12.5H10' />
    </Icon>
  );
}
