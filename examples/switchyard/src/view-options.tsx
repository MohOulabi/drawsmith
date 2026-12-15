import {
  Menu,
  MenuContent,
  MenuItem,
  MenuSeparator,
  MenuTrigger,
} from '@ui-sdk/react/menu';
import {
  Check,
  ChevronDown,
  Columns2,
  Copy,
  Download,
  FileCode,
  GitCommitHorizontal,
  LayoutGrid,
  Monitor,
  Rows2,
  Settings2,
} from 'lucide-react';

export type Layout = 'auto' | 'horizontal' | 'vertical';
export function ViewOptions({
  compact,
  setCompact,
  layout,
  setLayout,
}: {
  compact: boolean;
  setCompact: (value: boolean) => void;
  layout: Layout;
  setLayout: (value: Layout) => void;
}) {
  return (
    <Menu>
      <MenuTrigger className='view' aria-label='View options'>
        <Settings2 />
        <span>View</span>
        <ChevronDown />
      </MenuTrigger>
      <MenuContent className='pop preferences' align='start' sideOffset={6}>
        <div className='menu-title'>Commit nodes</div>
        <MenuItem
          value='detailed'
          className='option'
          onSelect={() => setCompact(false)}
        >
          <LayoutGrid />
          Detailed{!compact && <Check />}
        </MenuItem>
        <MenuItem
          value='compact'
          className='option'
          onSelect={() => setCompact(true)}
        >
          <GitCommitHorizontal />
          Compact{compact && <Check />}
        </MenuItem>
        <MenuSeparator />
        <div className='menu-title'>Layout</div>
        {(
          [
            ['auto', 'Automatic', Monitor],
            ['horizontal', 'Left to right', Columns2],
            ['vertical', 'Top to bottom', Rows2],
          ] as const
        ).map(([id, label, Icon]) => (
          <MenuItem
            value={id}
            className='option'
            key={id}
            onSelect={() => setLayout(id)}
          >
            <Icon />
            {label}
            {layout === id && <Check />}
          </MenuItem>
        ))}
        <MenuSeparator />
        <p className='view-help'>
          Drag empty space or scroll to pan. Pinch or hold Ctrl or ⌘ while
          scrolling to zoom. Press 0 to fit.
        </p>
      </MenuContent>
    </Menu>
  );
}

export function ExportMenu({ save }: { save: (copy: boolean) => void }) {
  return (
    <Menu>
      <MenuTrigger className='button save' aria-label='Export graph'>
        <Download />
        <span>Export</span>
        <ChevronDown />
      </MenuTrigger>
      <MenuContent className='pop preferences' align='end' sideOffset={7}>
        <MenuItem value='svg' className='option' onSelect={() => save(false)}>
          <FileCode />
          Export SVG
        </MenuItem>
        <MenuItem value='copy' className='option' onSelect={() => save(true)}>
          <Copy />
          Copy SVG code
        </MenuItem>
      </MenuContent>
    </Menu>
  );
}
