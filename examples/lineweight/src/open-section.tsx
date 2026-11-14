import * as React from 'react';
import { AlignCenterIcon } from '@/components/icons/align-center';
import { AlignLeftIcon } from '@/components/icons/align-left';
import { AlignRightIcon } from '@/components/icons/align-right';
import { ChevronDownIcon } from '@/components/icons/chevron-down';
import { CodeIcon } from '@/components/icons/code';
import { ConnectorIcon } from '@/components/icons/connector';
import { CornerIcon } from '@/components/icons/corner';
import { ExportIcon } from '@/components/icons/export';
import { EyeIcon } from '@/components/icons/eye';
import { FrameIcon } from '@/components/icons/frame';
import { GridIcon } from '@/components/icons/grid';
import { HistoryIcon } from '@/components/icons/history';
import { NoteIcon } from '@/components/icons/note';
import { PanIcon } from '@/components/icons/pan';
import { PlayIcon } from '@/components/icons/play';
import { QueryIcon } from '@/components/icons/query';
import { RedoIcon } from '@/components/icons/redo';
import { SearchIcon } from '@/components/icons/search';
import { SelectIcon } from '@/components/icons/select';
import { TextIcon } from '@/components/icons/text';
import { UndoIcon } from '@/components/icons/undo';
import {
  PIGMENT_NAMES,
  PIGMENT_NAMES_AR,
  PIGMENTS,
} from '@/components/swatch-picker';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from '@/components/ui/breadcrumb';
import { Button } from '@/components/ui/button';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible';
import {
  Command,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandMatch,
  CommandShortcut,
} from '@/components/ui/command';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { Kbd } from '@/components/ui/kbd';
import { Label } from '@/components/ui/label';
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from '@/components/ui/popover';
import { PortalContainer } from '@/components/ui/portal-container';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Separator } from '@/components/ui/separator';
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  Toolbar,
  ToolbarButton,
  ToolbarSeparator,
  ToolbarToggleGroup,
  ToolbarToggleItem,
} from '@/components/ui/toolbar';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import type { Copy, Lang } from './copy';
import { Section } from './section';

// What is drawn open stays open, and never takes focus from the page as it
// opens.
function keep(event: Event): void {
  event.preventDefault();
}

// A dropdown menu focuses itself as it opens, and offers no way to say
// otherwise; the menu drawn open hands focus back to the page as it mounts.
function giveBackFocus(menu: HTMLDivElement | null): void {
  if (!menu) return;
  requestAnimationFrame(() => {
    if (menu.contains(document.activeElement))
      (document.activeElement as HTMLElement).blur();
  });
}

/** A labelled stage for one open part. */
function Stage({
  label,
  className = '',
  children,
}: {
  label: string;
  className?: string;
  children: React.ReactNode;
}): React.JSX.Element {
  return (
    <figure className={`m-0 grid content-start gap-3 ${className}`}>
      <figcaption className='text-meta text-ink-soft'>{label}</figcaption>
      {children}
    </figure>
  );
}

/** The editor's toolbar as a host would build it from the primitives. */
export function EditorToolbar({
  t,
  tipOpen,
}: {
  t: Copy;
  tipOpen?: boolean;
}): React.JSX.Element {
  return (
    <Toolbar aria-label={t.editor} className='border border-rule'>
      <ToolbarButton size='icon' aria-label={t.undo}>
        <UndoIcon />
      </ToolbarButton>
      <ToolbarButton size='icon' aria-label={t.redo} disabled>
        <RedoIcon />
      </ToolbarButton>
      <ToolbarSeparator />
      <Tooltip open={tipOpen}>
        <TooltipTrigger asChild>
          <ToolbarButton size='icon' aria-label={t.alignLeft}>
            <AlignLeftIcon />
          </ToolbarButton>
        </TooltipTrigger>
        <TooltipContent side='bottom'>
          {t.alignLeft}
          <Kbd>⌥A</Kbd>
        </TooltipContent>
      </Tooltip>
      <ToolbarButton size='icon' aria-label={t.alignCentre}>
        <AlignCenterIcon />
      </ToolbarButton>
      <ToolbarButton size='icon' aria-label={t.alignRight}>
        <AlignRightIcon />
      </ToolbarButton>
      <ToolbarToggleGroup type='multiple' defaultValue={['grid']}>
        <ToolbarToggleItem value='grid' aria-label={t.snap}>
          <GridIcon />
        </ToolbarToggleItem>
      </ToolbarToggleGroup>
      <ToolbarSeparator />
      <ToolbarButton>
        <CodeIcon />
        {t.mermaid}
      </ToolbarButton>
      <span className='flex-1' />
      <ToolbarButton>
        <SearchIcon />
        {t.commands}
        <Kbd>⌘K</Kbd>
      </ToolbarButton>
      <ToolbarButton>
        <ExportIcon />
        {t.export}
      </ToolbarButton>
    </Toolbar>
  );
}

/** The parts that open, drawn open. */
export function OpenSection({
  t,
  lang,
}: {
  t: Copy;
  lang: Lang;
}): React.JSX.Element {
  const names = lang === 'ar' ? PIGMENT_NAMES_AR : PIGMENT_NAMES;
  const [colour, setColour] = React.useState('rose');
  const [elementsOpen, setElementsOpen] = React.useState(true);
  // What is drawn open floats inside this section rather than at the end of
  // the page, so it is read with the section it belongs to.
  const [layer, setLayer] = React.useState<HTMLElement | null>(null);
  return (
    <Section id='open' title={t.open.title} intro={t.open.intro}>
      <div ref={setLayer} />
      <PortalContainer container={layer}>
        <Stage label={t.editor} className='pb-16'>
          <EditorToolbar t={t} tipOpen />
        </Stage>

        {/* The menu is drawn with its colour submenu open beside it, about
            400 px across: it has a row of its own until three columns
            leave it that much room. */}
        <div className='mt-10 grid gap-x-10 gap-y-12 md:grid-cols-2 xl:grid-cols-3'>
          <Stage
            label={t.menu.open}
            className='min-h-[400px] md:col-span-2 xl:col-span-1'
          >
            <DropdownMenu open modal={false}>
              <DropdownMenuTrigger asChild>
                <Button variant='plain' className='w-fit'>
                  {t.menu.open}
                  <ChevronDownIcon size={16} />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                ref={giveBackFocus}
                onCloseAutoFocus={keep}
                className='w-[236px]'
              >
                <DropdownMenuItem>
                  {t.menu.cut}
                  <DropdownMenuShortcut>⌘X</DropdownMenuShortcut>
                </DropdownMenuItem>
                <DropdownMenuItem>
                  {t.menu.copy}
                  <DropdownMenuShortcut>⌘C</DropdownMenuShortcut>
                </DropdownMenuItem>
                <DropdownMenuItem disabled>
                  {t.menu.paste}
                  <DropdownMenuShortcut>⌘V</DropdownMenuShortcut>
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuSub open>
                  <DropdownMenuSubTrigger>
                    {t.menu.colour}
                  </DropdownMenuSubTrigger>
                  <DropdownMenuSubContent>
                    <DropdownMenuRadioGroup
                      value={colour}
                      onValueChange={setColour}
                    >
                      {PIGMENTS.slice(0, 5).map(key => (
                        <DropdownMenuRadioItem key={key} value={key}>
                          {names[key]}
                        </DropdownMenuRadioItem>
                      ))}
                    </DropdownMenuRadioGroup>
                  </DropdownMenuSubContent>
                </DropdownMenuSub>
                <DropdownMenuItem>
                  {t.menu.front}
                  <DropdownMenuShortcut>⌘]</DropdownMenuShortcut>
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem>
                  {t.menu.delete}
                  <DropdownMenuShortcut>⌫</DropdownMenuShortcut>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </Stage>

          <Stage label={t.popover.title} className='min-h-[200px]'>
            <Popover open>
              <PopoverTrigger asChild>
                <Button variant='plain' className='w-fit'>
                  <CornerIcon />
                  {t.popover.trigger}
                </Button>
              </PopoverTrigger>
              <PopoverContent
                align='start'
                aria-labelledby='open-popover-title'
                onOpenAutoFocus={keep}
                onCloseAutoFocus={keep}
                className='w-64'
              >
                <PopoverHeader>
                  <PopoverTitle id='open-popover-title'>
                    {t.popover.title}
                  </PopoverTitle>
                  <PopoverDescription>
                    {t.popover.description}
                  </PopoverDescription>
                </PopoverHeader>
                <div className='flex items-end gap-3' aria-hidden='true'>
                  <span className='h-8 w-12 border-(length:--lw-stroke-line) border-ink rounded-soft' />
                  <span className='h-8 w-12 border-(length:--lw-stroke-line) border-ink rounded-round' />
                </div>
              </PopoverContent>
            </Popover>
          </Stage>

          <Stage label={t.palette}>
            <Command
              className='rounded-soft border-(length:--lw-stroke-line) border-ink'
              defaultValue={t.command.alignLeft}
              label={t.palette}
            >
              <CommandInput
                value={t.command.query}
                readOnly
                aria-label={t.palette}
                end={<Kbd>esc</Kbd>}
              />
              <CommandList>
                <CommandGroup heading={t.command.arrange}>
                  <CommandItem value={t.command.alignLeft}>
                    <AlignLeftIcon />
                    <CommandMatch
                      text={t.command.alignLeft}
                      query={t.command.query}
                    />
                    <CommandShortcut>⌥A</CommandShortcut>
                  </CommandItem>
                  <CommandItem value={t.command.alignCentre}>
                    <AlignCenterIcon />
                    <CommandMatch
                      text={t.command.alignCentre}
                      query={t.command.query}
                    />
                    <CommandShortcut>⌥H</CommandShortcut>
                  </CommandItem>
                  <CommandItem value={t.command.alignRight}>
                    <AlignRightIcon />
                    <CommandMatch
                      text={t.command.alignRight}
                      query={t.command.query}
                    />
                    <CommandShortcut>⌥D</CommandShortcut>
                  </CommandItem>
                </CommandGroup>
                <CommandGroup heading={t.command.layout} forceMount>
                  <CommandItem value={t.command.relayout} forceMount>
                    <PlayIcon />
                    {t.command.relayout}
                    <CommandShortcut>⇧L</CommandShortcut>
                  </CommandItem>
                </CommandGroup>
              </CommandList>
            </Command>
          </Stage>
        </div>

        <div className='mt-14 grid gap-x-10 gap-y-12 md:grid-cols-[auto_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.2fr)]'>
          <Stage label={t.select}>
            <Toolbar
              orientation='vertical'
              aria-label={t.select}
              className='border border-rule'
            >
              <ToolbarToggleGroup type='single' defaultValue='select'>
                <ToolbarToggleItem value='select' aria-label={t.select}>
                  <SelectIcon />
                </ToolbarToggleItem>
                <ToolbarToggleItem value='pan' aria-label={t.pan}>
                  <PanIcon />
                </ToolbarToggleItem>
              </ToolbarToggleGroup>
              <ToolbarSeparator />
              <ToolbarButton size='icon' aria-label={t.connector}>
                <ConnectorIcon />
              </ToolbarButton>
              <ToolbarButton size='icon' aria-label={t.frame}>
                <FrameIcon />
              </ToolbarButton>
              <ToolbarButton size='icon' aria-label={t.text}>
                <TextIcon />
              </ToolbarButton>
            </Toolbar>
          </Stage>
          <Stage label={t.elements.title}>
            <div className='border border-rule bg-ground-raised py-1.5'>
              <Collapsible open={elementsOpen} onOpenChange={setElementsOpen}>
                <CollapsibleTrigger className='group flex h-[30px] w-full cursor-pointer items-center gap-1.5 rounded-soft px-2 text-start text-ui font-semibold text-ink outline-none hover:bg-ground-sunk focus-visible:focus-ring-inset'>
                  <ChevronDownIcon
                    size={12}
                    className='text-ink-soft transition-transform duration-(--lw-duration-state) ease-calm group-data-[state=closed]:-rotate-90 rtl:group-data-[state=closed]:rotate-90'
                  />
                  <FrameIcon size={16} className='text-generated' />
                  {t.elements.storefront}
                </CollapsibleTrigger>
                <CollapsibleContent>
                  <ul className='m-0 list-none p-0'>
                    {[t.elements.cart, t.elements.checkout].map(name => (
                      <li
                        key={name}
                        className='flex h-[30px] items-center gap-1.5 rounded-soft ps-8 pe-2 text-ui hover:bg-ground-sunk'
                      >
                        <span className='h-2.5 w-4 rounded-[1px] border-(length:--lw-stroke-line) border-generated' />
                        {name}
                      </li>
                    ))}
                    <li className='flex h-[30px] items-center gap-1.5 rounded-soft bg-hand-wash ps-8 pe-2 text-ui shadow-[inset_0_0_0_1px_var(--lw-hand)]'>
                      <span className='h-2.5 w-4 rounded-[1px] border-(length:--lw-stroke-line) border-hand' />
                      {t.elements.release}
                      <EyeIcon size={16} className='ms-auto text-ink-soft' />
                    </li>
                  </ul>
                </CollapsibleContent>
              </Collapsible>
            </div>
          </Stage>

          <Stage label={t.history.title}>
            <ScrollArea
              className='h-[210px] border border-rule bg-ground-raised'
              aria-label={t.history.title}
            >
              <ol className='m-0 list-none px-3.5 py-1'>
                {t.history.items.map((item, i) => (
                  <li
                    key={item}
                    className={`flex items-start gap-2 border-b border-dotted border-rule py-2 text-ui leading-snug ${i < 4 ? 'text-ink' : 'text-generated-ink'}`}
                  >
                    <HistoryIcon size={14} className='mt-0.5 text-ink-soft' />
                    {item}
                  </li>
                ))}
              </ol>
            </ScrollArea>
          </Stage>

          <Stage label={t.link}>
            <div className='grid gap-1'>
              <Label htmlFor='link-field'>{t.link}</Label>
              <Input
                id='link-field'
                defaultValue={t.linkValue}
                dir='ltr'
                aria-invalid
                aria-describedby='link-field-error'
              />
              <p
                id='link-field-error'
                className='mt-1 grid grid-cols-[16px_minmax(0,1fr)] gap-1.5 text-meta leading-snug text-ink'
              >
                <QueryIcon size={16} className='mt-px' />
                {t.linkError}
              </p>
            </div>
            <Separator className='my-2' />
            <Breadcrumb>
              <BreadcrumbList>
                <BreadcrumbItem>
                  <BreadcrumbLink href='#open'>
                    {t.breadcrumbStart}
                  </BreadcrumbLink>
                </BreadcrumbItem>
                <BreadcrumbSeparator />
                <BreadcrumbItem>
                  <BreadcrumbPage>{t.breadcrumbPage}</BreadcrumbPage>
                </BreadcrumbItem>
              </BreadcrumbList>
            </Breadcrumb>
          </Stage>
        </div>

        <div className='mt-14 grid gap-x-10 gap-y-12 md:grid-cols-2'>
          <div className='grid content-start gap-4'>
            <Alert>
              <NoteIcon />
              <AlertTitle>{t.note.title}</AlertTitle>
              <AlertDescription>{t.note.body}</AlertDescription>
            </Alert>
            <Alert variant='query'>
              <QueryIcon />
              <AlertTitle>{t.query.title}</AlertTitle>
              <AlertDescription>{t.query.body}</AlertDescription>
            </Alert>
          </div>
          <Table>
            <TableCaption>{t.table.caption}</TableCaption>
            <TableHeader>
              <TableRow>
                <TableHead>{t.table.prop}</TableHead>
                <TableHead>{t.table.type}</TableHead>
                <TableHead>{t.table.does}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {t.table.rows.map(([prop, type, does]) => (
                <TableRow
                  key={prop}
                  data-state={prop === 'theme' ? 'selected' : undefined}
                >
                  <TableCell>
                    <code dir='ltr'>{prop}</code>
                  </TableCell>
                  <TableCell>
                    <code dir='ltr'>{type}</code>
                  </TableCell>
                  <TableCell>{does}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </PortalContainer>
    </Section>
  );
}
