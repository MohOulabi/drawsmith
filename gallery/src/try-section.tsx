import * as React from 'react';
import { AlignCenterIcon } from '@/components/icons/align-center';
import { AlignLeftIcon } from '@/components/icons/align-left';
import { AlignRightIcon } from '@/components/icons/align-right';
import { ChevronDownIcon } from '@/components/icons/chevron-down';
import { PigmentIcon } from '@/components/icons/pigment';
import { PlayIcon } from '@/components/icons/play';
import { SearchIcon } from '@/components/icons/search';
import {
  PIGMENT_NAMES,
  PIGMENT_NAMES_AR,
  PIGMENTS,
  SwatchPicker,
} from '@/components/swatch-picker';
import { Button } from '@/components/ui/button';
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandMatch,
  CommandShortcut,
} from '@/components/ui/command';
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuRadioGroup,
  ContextMenuRadioItem,
  ContextMenuSeparator,
  ContextMenuShortcut,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
  ContextMenuTrigger,
} from '@/components/ui/context-menu';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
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
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Slider } from '@/components/ui/slider';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import type { Copy, Lang } from './copy';
import { EditorToolbar } from './open-section';
import { Section } from './section';

/** Controls to open and drive by pointer and keyboard. */
export function TrySection({
  t,
  lang,
}: {
  t: Copy;
  lang: Lang;
}): React.JSX.Element {
  const names = lang === 'ar' ? PIGMENT_NAMES_AR : PIGMENT_NAMES;
  const [paletteOpen, setPaletteOpen] = React.useState(false);
  const [query, setQuery] = React.useState('');
  const [colour, setColour] = React.useState('rose');
  const [grid, setGrid] = React.useState(true);
  const [stroke, setStroke] = React.useState([1.4]);
  const [last, setLast] = React.useState('');

  // Mod+K opens the palette from anywhere on the page.
  React.useEffect(() => {
    function onKey(event: KeyboardEvent): void {
      if (event.key.toLowerCase() === 'k' && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        setPaletteOpen(open => !open);
      }
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  function run(name: string): void {
    setLast(name);
    setPaletteOpen(false);
  }

  const commands = [
    { name: t.command.alignLeft, icon: <AlignLeftIcon />, keys: '⌥A' },
    { name: t.command.alignCentre, icon: <AlignCenterIcon />, keys: '⌥H' },
    { name: t.command.alignRight, icon: <AlignRightIcon />, keys: '⌥D' },
  ];

  return (
    <Section id='try' title={t.try.title} intro={t.try.intro}>
      <div id='try-toolbar'>
        <EditorToolbar t={t} />
      </div>

      <div className='mt-8 flex flex-wrap items-start gap-3'>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button id='try-menu' variant='plain' size='sm'>
              {t.menu.open}
              <ChevronDownIcon size={16} />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent>
            <DropdownMenuLabel>{t.menu.open}</DropdownMenuLabel>
            <DropdownMenuItem onSelect={() => setLast(t.menu.duplicate)}>
              {t.menu.duplicate}
              <DropdownMenuShortcut>⌘D</DropdownMenuShortcut>
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => setLast(t.menu.front)}>
              {t.menu.front}
              <DropdownMenuShortcut>⌘]</DropdownMenuShortcut>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuCheckboxItem
              checked={grid}
              onCheckedChange={value => setGrid(value === true)}
            >
              {t.snap}
            </DropdownMenuCheckboxItem>
          </DropdownMenuContent>
        </DropdownMenu>

        <Dialog>
          <DialogTrigger asChild>
            <Button id='try-dialog' variant='plain' size='sm'>
              {t.dialog.trigger}
            </Button>
          </DialogTrigger>
          <DialogContent closeLabel={t.dialog.close}>
            <DialogHeader>
              <DialogTitle>{t.dialog.title}</DialogTitle>
              <DialogDescription>{t.dialog.description}</DialogDescription>
            </DialogHeader>
            <div className='grid gap-1'>
              <Label htmlFor='dialog-name'>{t.dialog.name}</Label>
              <Input id='dialog-name' defaultValue={t.dialog.value} dir='ltr' />
            </div>
            <DialogFooter>
              <DialogClose asChild>
                <Button variant='plain'>{t.dialog.cancel}</Button>
              </DialogClose>
              <DialogClose asChild>
                <Button>{t.dialog.save}</Button>
              </DialogClose>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <Button
          id='try-palette'
          variant='plain'
          size='sm'
          onClick={() => setPaletteOpen(true)}
        >
          <SearchIcon />
          {t.palette}
          <Kbd>⌘K</Kbd>
        </Button>
        <CommandDialog
          open={paletteOpen}
          onOpenChange={setPaletteOpen}
          title={t.command.title}
          description={t.command.description}
        >
          <CommandInput
            placeholder={t.command.placeholder}
            value={query}
            onValueChange={setQuery}
            end={<Kbd>esc</Kbd>}
          />
          <CommandList>
            <CommandEmpty>{t.command.empty}</CommandEmpty>
            <CommandGroup heading={t.command.arrange}>
              {commands.map(command => (
                <CommandItem
                  key={command.name}
                  value={command.name}
                  onSelect={() => run(command.name)}
                >
                  {command.icon}
                  <CommandMatch text={command.name} query={query} />
                  <CommandShortcut>{command.keys}</CommandShortcut>
                </CommandItem>
              ))}
            </CommandGroup>
            <CommandGroup heading={t.command.layout}>
              <CommandItem
                value={t.command.relayout}
                onSelect={() => run(t.command.relayout)}
              >
                <PlayIcon />
                <CommandMatch text={t.command.relayout} query={query} />
                <CommandShortcut>⇧L</CommandShortcut>
              </CommandItem>
            </CommandGroup>
          </CommandList>
        </CommandDialog>

        <Popover>
          <PopoverTrigger asChild>
            <Button id='try-popover' variant='plain' size='sm'>
              <PigmentIcon />
              {t.colourName}
            </Button>
          </PopoverTrigger>
          <PopoverContent align='start' aria-labelledby='try-popover-title'>
            <PopoverHeader>
              <PopoverTitle id='try-popover-title'>{t.colourName}</PopoverTitle>
              <PopoverDescription>{names[colour as 'rose']}</PopoverDescription>
            </PopoverHeader>
            <SwatchPicker
              aria-labelledby='try-popover-title'
              names={names}
              value={colour as never}
              onValueChange={setColour}
            />
          </PopoverContent>
        </Popover>

        <div className='w-56'>
          <Select defaultValue='LR'>
            <SelectTrigger id='try-select' aria-label={t.direction}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {(['TB', 'LR', 'BT', 'RL'] as const).map(d => (
                <SelectItem key={d} value={d}>
                  {t.directions[d]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <ContextMenu>
        <ContextMenuTrigger
          id='try-context'
          tabIndex={0}
          aria-label={t.contextTarget}
          className='mt-6 grid h-40 place-items-center rounded-soft border border-dashed border-rule-strong bg-ground-raised bg-[radial-gradient(circle,var(--lw-rule)_1px,transparent_1.2px)] bg-size-[20px_20px] text-ui text-ink-soft outline-none focus-visible:focus-ring'
        >
          {t.contextTarget}
        </ContextMenuTrigger>
        <ContextMenuContent className='w-[236px]'>
          <ContextMenuItem onSelect={() => setLast(t.menu.cut)}>
            {t.menu.cut}
            <ContextMenuShortcut>⌘X</ContextMenuShortcut>
          </ContextMenuItem>
          <ContextMenuItem onSelect={() => setLast(t.menu.copy)}>
            {t.menu.copy}
            <ContextMenuShortcut>⌘C</ContextMenuShortcut>
          </ContextMenuItem>
          <ContextMenuItem disabled>
            {t.menu.paste}
            <ContextMenuShortcut>⌘V</ContextMenuShortcut>
          </ContextMenuItem>
          <ContextMenuSeparator />
          <ContextMenuItem onSelect={() => setLast(t.menu.connect)}>
            {t.menu.connect}
            <ContextMenuShortcut>C</ContextMenuShortcut>
          </ContextMenuItem>
          <ContextMenuSub>
            <ContextMenuSubTrigger>{t.menu.colour}</ContextMenuSubTrigger>
            <ContextMenuSubContent>
              <ContextMenuRadioGroup value={colour} onValueChange={setColour}>
                {PIGMENTS.map(key => (
                  <ContextMenuRadioItem key={key} value={key}>
                    {names[key]}
                  </ContextMenuRadioItem>
                ))}
              </ContextMenuRadioGroup>
            </ContextMenuSubContent>
          </ContextMenuSub>
          <ContextMenuSeparator />
          <ContextMenuItem onSelect={() => setLast(t.menu.delete)}>
            {t.menu.delete}
            <ContextMenuShortcut>⌫</ContextMenuShortcut>
          </ContextMenuItem>
        </ContextMenuContent>
      </ContextMenu>

      <div className='mt-8 grid gap-x-10 gap-y-8 md:grid-cols-2'>
        <div className='grid content-start gap-5'>
          <div className='grid gap-2'>
            <Label id='try-colour-label'>{t.colourName}</Label>
            <SwatchPicker
              id='try-swatches'
              aria-labelledby='try-colour-label'
              names={names}
              value={colour as never}
              onValueChange={setColour}
            />
          </div>
          <div className='grid gap-2'>
            <Label id='try-shape-label'>{t.shape}</Label>
            <ToggleGroup
              id='try-toggles'
              type='single'
              defaultValue='left'
              aria-labelledby='try-shape-label'
            >
              <ToggleGroupItem value='left'>{t.left}</ToggleGroupItem>
              <ToggleGroupItem value='centre'>{t.centre}</ToggleGroupItem>
              <ToggleGroupItem value='right'>{t.right}</ToggleGroupItem>
            </ToggleGroup>
          </div>
          <div className='grid gap-2'>
            <Label id='try-stroke-label'>
              {t.stroke} · {t.strokeValue(stroke[0] ?? 0)}
            </Label>
            <Slider
              id='try-slider'
              className='max-w-64'
              value={stroke}
              onValueChange={setStroke}
              min={0.5}
              max={3}
              step={0.1}
              thumbLabels={[t.stroke]}
            />
          </div>
          <RadioGroup
            id='try-radio'
            defaultValue='TB'
            aria-label={t.direction}
            className='grid-cols-2'
          >
            {(['TB', 'LR', 'BT', 'RL'] as const).map(d => (
              <div key={d} className='flex items-center gap-2'>
                <RadioGroupItem value={d} id={`try-radio-${d}`} />
                <Label htmlFor={`try-radio-${d}`} className='text-ui text-ink'>
                  {t.directions[d]}
                </Label>
              </div>
            ))}
          </RadioGroup>
        </div>
        <Tabs id='try-tabs' defaultValue='engine'>
          <TabsList>
            <TabsTrigger value='engine'>{t.engine}</TabsTrigger>
            <TabsTrigger value='ui'>{t.interface}</TabsTrigger>
            <TabsTrigger value='theme'>{t.themeTab}</TabsTrigger>
          </TabsList>
          <TabsContent value='engine' className='max-w-[52ch] text-ink-soft'>
            {t.note.body}
          </TabsContent>
          <TabsContent value='ui' className='max-w-[52ch] text-ink-soft'>
            {t.open.intro}
          </TabsContent>
          <TabsContent value='theme' className='max-w-[52ch] text-ink-soft'>
            {t.diagram.intro}
          </TabsContent>
        </Tabs>
      </div>
      <p className='sr-only' aria-live='polite' id='try-last'>
        {last}
      </p>
    </Section>
  );
}
