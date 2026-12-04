'use client';

import type { HexColor } from '@drawsmith/core';
import { Direction } from 'radix-ui';
import * as React from 'react';
import { DropperIcon } from '@/components/icons/dropper';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cssToHex, type Hsv, hexToHsv, hsvToHex, readHex } from '@/lib/colour';
import { cn } from '@/lib/utils';

/** The colour picker's words. */
export interface ColourPickerLabels {
  /** The area's name: saturation across, brightness up. */
  readonly area: string;
  /** What kind of control the area is, read out in place of "slider". */
  readonly areaKind: string;
  /** The area's value in words, from whole percentages and the hex,
   *  which is null while no colour is set. */
  areaValue(saturation: number, brightness: number, hex: string | null): string;
  readonly hue: string;
  /** The hue's value in words, from whole degrees. */
  hueValue(degrees: number): string;
  /** The hex field's name. */
  readonly hex: string;
  /** Said under the hex field when what was typed is not a hex colour. */
  readonly notHex: string;
  /** The eye dropper's name. */
  readonly dropper: string;
}

/** The colour picker's words in English. */
export const COLOUR_PICKER_LABELS: ColourPickerLabels = {
  area: 'Saturation and brightness',
  areaKind: 'two-way slider',
  areaValue: (s, b, hex) =>
    `Saturation ${s}%, brightness ${b}%${hex ? `, ${hex}` : ''}`,
  hue: 'Hue',
  hueValue: d => `${d} degrees`,
  hex: 'Hex',
  notHex: 'Not a hex colour. Use 3, 6 or 8 digits, such as #2f6f8f.',
  dropper: 'Pick a colour from the screen',
};

/** The colour picker's words in Arabic. */
export const COLOUR_PICKER_LABELS_AR: ColourPickerLabels = {
  area: 'التشبّع والسطوع',
  areaKind: 'منزلق باتجاهين',
  areaValue: (s, b, hex) =>
    `التشبّع ${s}%، السطوع ${b}%${hex ? `، ${hex}` : ''}`,
  hue: 'الصبغة',
  hueValue: d => `${d} درجة`,
  hex: 'الرمز الست عشري',
  notHex: 'هذا ليس رمز لون. اكتب ٣ أو ٦ أو ٨ خانات، مثل ‎#2f6f8f.',
  dropper: 'التقط لونًا من الشاشة',
};

/** What the colour picker takes. */
export interface ColourPickerProps
  extends Omit<
    React.ComponentProps<'fieldset'>,
    'onChange' | 'defaultValue' | 'children' | 'disabled'
  > {
  /** The colour set, as hex, or null when none is: the hex field is then
   *  empty and says `placeholder`, the sliders say `unsetText`, and the
   *  area and hue start from `from`, or from a neutral grey with no thumb
   *  drawn. The first drag or key sets a colour from there. */
  value: HexColor | null;
  /** Where the area and hue start while `value` is null: the colour drawn
   *  for what is in force, such as a pigment as the theme draws it. */
  from?: HexColor | null;
  /** The hex field's placeholder while `value` is null. */
  placeholder?: string;
  /** What the sliders say while `value` is null, in place of a colour:
   *  "Default", "Mixed" or a pigment's name. Absent: their numbers alone. */
  unsetText?: string;
  /**
   * Called with each colour chosen: six hex digits from the area, the hue
   * and the eye dropper, and as typed (three digits written out as six,
   * or eight with alpha) from the hex field. `continued` is true when the
   * change carries on the gesture the last one began (a drag, a run of
   * arrow keys), so a host can make the whole gesture one undo step. A
   * drag sends at most one change a frame.
   */
  onValueChange(value: HexColor, continued: boolean): void;
  /** The words; English by default. */
  labels?: ColourPickerLabels;
  disabled?: boolean;
}

const GREY: Hsv = { h: 0, s: 0, v: 0.5 };
/** The hue thumb's width in pixels (`size-3.5`). */
const THUMB = 14;
const clamp01 = (n: number): number => Math.min(1, Math.max(0, n));
const pct = (n: number): number => Math.round(n * 100);

/** `next` as the picker should hold it: a grey or black keeps the hue it
 *  had, and black keeps its saturation, so they are not lost to a value
 *  that does not carry them. */
function adopt(held: Hsv, hex: HexColor): Hsv {
  const next = hexToHsv(hex);
  return {
    h: next.s === 0 || next.v === 0 ? held.h : next.h,
    s: next.v === 0 ? held.s : next.s,
    v: next.v,
  };
}

interface EyeDropperResult {
  sRGBHex: string;
}
type EyeDropperClass = new () => { open(): Promise<EyeDropperResult> };

const never = () => () => {};
/** The browser's eye dropper, where it has one. */
function eyeDropper(): EyeDropperClass | undefined {
  return typeof window === 'undefined'
    ? undefined
    : (window as { EyeDropper?: EyeDropperClass }).EyeDropper;
}

/** The key that moves along the line towards its end, mirrored in a
 *  right-to-left page. */
function along(key: string, rtl: boolean): -1 | 0 | 1 {
  if (key === 'ArrowRight') return rtl ? -1 : 1;
  if (key === 'ArrowLeft') return rtl ? 1 : -1;
  return 0;
}

/**
 * A colour picker: an area of saturation (across, from the start of the
 * line) and brightness (up) for the hue, a hue track under it, and a hex
 * field that takes typed and pasted values on Enter or on leaving it,
 * Escape putting it back, with the browser's eye dropper beside it where
 * there is one. The area and the track are sliders for the keys: the
 * arrows move by 1, with Shift by 10, Page Up and Page Down by 10
 * brightness or 30 degrees, Home and End to either end; across, they
 * follow the page's direction. A press or a finger on either takes the
 * pointer until it lifts. Nothing in it moves of its own accord.
 */
export function ColourPicker({
  value,
  onValueChange,
  labels = COLOUR_PICKER_LABELS,
  disabled = false,
  from = null,
  placeholder,
  unsetText,
  className,
  ...props
}: ColourPickerProps): React.JSX.Element {
  const rtl = Direction.useDirection() === 'rtl';
  const [hsv, setHsv] = React.useState<Hsv>(() =>
    value ? hexToHsv(value) : GREY
  );
  const held = React.useRef(hsv);
  // The last colour sent or taken from `value`, so an unchanged colour is
  // never sent again.
  const sent = React.useRef<HexColor | null>(value ? readHex(value) : null);
  // Whether the gesture under way has sent a change yet.
  const open = React.useRef(false);
  const dragging = React.useRef(false);
  const stepping = React.useRef(false);
  const frame = React.useRef(0);
  const waiting = React.useRef<HexColor | null>(null);
  const change = React.useRef(onValueChange);
  change.current = onValueChange;

  // A value from outside (another selection, undo) is taken up, unless it
  // is what a drag in hand sent a moment ago.
  React.useEffect(() => {
    if (dragging.current) return;
    const own = value ? readHex(value) : null;
    // With none set, nothing has been sent, so the first change is.
    sent.current = own;
    const hex = own ?? (from ? readHex(from) : null);
    if (!hex) return;
    if (hex.slice(0, 7) === hsvToHex(held.current)) return;
    held.current = adopt(held.current, hex);
    setHsv(held.current);
  }, [value, from]);

  React.useEffect(() => () => cancelAnimationFrame(frame.current), []);

  const send = (hex: HexColor) => {
    if (hex === sent.current) return;
    sent.current = hex;
    change.current(hex, open.current);
    open.current = true;
  };
  const flush = () => {
    cancelAnimationFrame(frame.current);
    frame.current = 0;
    if (waiting.current) send(waiting.current);
    waiting.current = null;
  };
  /** Holds `next` and sends it: now, or with `later` on the next frame. */
  const hold = (next: Hsv, later = false) => {
    held.current = next;
    setHsv(next);
    const hex = hsvToHex(next);
    if (!later) {
      waiting.current = null;
      send(hex);
      return;
    }
    waiting.current = hex;
    if (!frame.current)
      frame.current = requestAnimationFrame(() => {
        frame.current = 0;
        if (waiting.current) send(waiting.current);
        waiting.current = null;
      });
  };

  /** A key on one of the sliders: a run of them is one gesture. */
  const stepped = (e: React.KeyboardEvent, next: Hsv | null) => {
    if (next === null) {
      if (e.key !== 'Shift') stepping.current = false;
      return;
    }
    e.preventDefault();
    if (!stepping.current) open.current = false;
    stepping.current = true;
    hold(next);
  };

  /** Pointer handlers for a slider: `at` reads a point as a colour. */
  const drag = (at: (e: React.PointerEvent<HTMLElement>) => Hsv) => ({
    onPointerDown: (e: React.PointerEvent<HTMLElement>) => {
      if (disabled || (e.pointerType === 'mouse' && e.button !== 0)) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      e.currentTarget.focus({ preventScroll: true });
      stepping.current = false;
      open.current = false;
      dragging.current = true;
      hold(at(e));
    },
    onPointerMove: (e: React.PointerEvent<HTMLElement>) => {
      if (dragging.current && e.currentTarget.hasPointerCapture(e.pointerId))
        hold(at(e), true);
    },
    onPointerUp: (e: React.PointerEvent<HTMLElement>) => {
      if (!dragging.current) return;
      dragging.current = false;
      flush();
      if (e.currentTarget.hasPointerCapture(e.pointerId))
        e.currentTarget.releasePointerCapture(e.pointerId);
    },
    onLostPointerCapture: () => {
      if (!dragging.current) return;
      dragging.current = false;
      flush();
    },
  });

  /** Where a point falls across an element, from the start of the line. */
  const across = (e: React.PointerEvent<HTMLElement>, inset = 0) => {
    const r = e.currentTarget.getBoundingClientRect();
    const x = clamp01((e.clientX - r.left - inset) / (r.width - 2 * inset));
    return rtl ? 1 - x : x;
  };

  const hex = hsvToHex(hsv);
  const kept = value ? readHex(value) : null;
  // A colour is set, or one is drawn for what is in force; without either
  // the thumbs are not drawn, so nothing claims a colour.
  const set = kept !== null;
  const thumbs = set || (from !== null && readHex(from) !== null);
  // Eight digits typed keep their alpha in the field while the colour is
  // theirs.
  const shown = !set ? '' : kept.slice(0, 7) === hex ? kept : hex;
  const hue = `hsl(${Math.round(hsv.h)} 100% 50%)`;
  const toEnd = rtl ? 'left' : 'right';

  return (
    <fieldset
      data-slot='colour-picker'
      disabled={disabled}
      className={cn(
        'm-0 grid min-w-0 gap-3 border-0 p-0',
        disabled && 'opacity-40',
        className
      )}
      {...props}
    >
      <div
        data-slot='colour-area'
        role='slider'
        tabIndex={disabled ? -1 : 0}
        aria-label={labels.area}
        aria-roledescription={labels.areaKind}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct(hsv.s)}
        aria-valuetext={
          set || unsetText === undefined
            ? labels.areaValue(pct(hsv.s), pct(hsv.v), set ? hex : null)
            : unsetText
        }
        aria-disabled={disabled || undefined}
        className={cn(
          'relative h-32 w-full touch-none rounded-soft border border-rule-strong outline-none select-none focus-visible:focus-ring',
          disabled ? 'cursor-not-allowed' : 'cursor-crosshair'
        )}
        style={{
          backgroundImage: `linear-gradient(to top, #000, transparent), linear-gradient(to ${toEnd}, #fff, ${hue})`,
        }}
        {...drag(e => {
          const r = e.currentTarget.getBoundingClientRect();
          return {
            h: held.current.h,
            s: across(e),
            v: 1 - clamp01((e.clientY - r.top) / r.height),
          };
        })}
        onKeyDown={e => {
          if (disabled) return;
          const { h, s, v } = held.current;
          const by = e.shiftKey ? 0.1 : 0.01;
          const x = along(e.key, rtl);
          const next: Hsv | null = x
            ? { h, s: clamp01(s + x * by), v }
            : e.key === 'ArrowUp'
              ? { h, s, v: clamp01(v + by) }
              : e.key === 'ArrowDown'
                ? { h, s, v: clamp01(v - by) }
                : e.key === 'PageUp'
                  ? { h, s, v: clamp01(v + 0.1) }
                  : e.key === 'PageDown'
                    ? { h, s, v: clamp01(v - 0.1) }
                    : e.key === 'Home'
                      ? { h, s: 0, v }
                      : e.key === 'End'
                        ? { h, s: 1, v }
                        : null;
          stepped(e, next);
        }}
        onFocus={() => {
          stepping.current = false;
        }}
      >
        <span
          hidden={!thumbs}
          data-slot='colour-area-thumb'
          aria-hidden='true'
          className='pointer-events-none absolute size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-ground-raised outline-2 outline-ink rtl:translate-x-1/2'
          style={{
            insetInlineStart: `${hsv.s * 100}%`,
            top: `${(1 - hsv.v) * 100}%`,
            backgroundColor: hex,
          }}
        />
      </div>
      <div
        data-slot='colour-hue'
        role='slider'
        tabIndex={disabled ? -1 : 0}
        aria-label={labels.hue}
        aria-valuemin={0}
        aria-valuemax={360}
        aria-valuenow={Math.round(hsv.h)}
        aria-valuetext={
          set || unsetText === undefined
            ? labels.hueValue(Math.round(hsv.h))
            : unsetText
        }
        aria-orientation='horizontal'
        aria-disabled={disabled || undefined}
        className={cn(
          'group/hue relative flex h-5 touch-none items-center rounded-soft outline-none select-none focus-visible:focus-ring',
          disabled ? 'cursor-not-allowed' : 'cursor-pointer'
        )}
        {...drag(e => ({ ...held.current, h: across(e, THUMB / 2) * 360 }))}
        onKeyDown={e => {
          if (disabled) return;
          const { h } = held.current;
          const by = e.shiftKey ? 10 : 1;
          const x = along(e.key, rtl);
          const turn = (d: number) => ({
            ...held.current,
            h: Math.min(360, Math.max(0, d)),
          });
          const next: Hsv | null = x
            ? turn(h + x * by)
            : e.key === 'ArrowUp'
              ? turn(h + by)
              : e.key === 'ArrowDown'
                ? turn(h - by)
                : e.key === 'PageUp'
                  ? turn(h + 30)
                  : e.key === 'PageDown'
                    ? turn(h - 30)
                    : e.key === 'Home'
                      ? turn(0)
                      : e.key === 'End'
                        ? turn(360)
                        : null;
          stepped(e, next);
        }}
        onFocus={() => {
          stepping.current = false;
        }}
      >
        <span
          data-slot='colour-hue-track'
          aria-hidden='true'
          className='h-2.5 w-full rounded-pill border border-rule-strong'
          style={{
            backgroundImage: `linear-gradient(to ${toEnd}, #f00, #ff0, #0f0, #0ff, #00f, #f0f, #f00)`,
          }}
        />
        <span
          hidden={!thumbs}
          data-slot='colour-hue-thumb'
          aria-hidden='true'
          className={cn(
            'pointer-events-none absolute top-1/2 size-3.5 -translate-y-1/2 rounded-soft edge-line border-ink bg-ground-raised',
            'transition-[border-color] duration-(--lw-duration-state) ease-calm',
            !disabled &&
              'group-hover/hue:border-hand group-active/hue:border-hand'
          )}
          // The thumb travels inside the track, its middle on the hue.
          style={{
            insetInlineStart: `calc(${hsv.h / 360} * (100% - ${THUMB}px))`,
          }}
        />
      </div>
      <HexRow
        shown={shown}
        placeholder={set ? undefined : placeholder}
        labels={labels}
        disabled={disabled}
        onCommit={next => {
          stepping.current = false;
          open.current = false;
          held.current = adopt(held.current, next);
          setHsv(held.current);
          send(next);
        }}
      />
    </fieldset>
  );
}

/** The hex field and the eye dropper. */
function HexRow({
  shown,
  placeholder,
  labels,
  disabled,
  onCommit,
}: {
  /** The colour set, or empty when none is. */
  shown: HexColor | '';
  placeholder: string | undefined;
  labels: ColourPickerLabels;
  disabled: boolean;
  onCommit(hex: HexColor): void;
}): React.JSX.Element {
  const id = React.useId();
  const [draft, setDraft] = React.useState<string | null>(null);
  const [wrong, setWrong] = React.useState(false);
  const Dropper = React.useSyncExternalStore(never, eyeDropper, () => {
    return undefined;
  });
  const restore = () => {
    setDraft(null);
    setWrong(false);
  };
  const commit = (leaving: boolean) => {
    if (draft === null) return;
    const hex = readHex(draft);
    if (hex) {
      if (hex !== shown) onCommit(hex);
      restore();
    } else if (leaving) restore();
    else setWrong(true);
  };
  return (
    <div className='grid gap-1.5'>
      <div className='flex items-center gap-1.5'>
        <label htmlFor={id} className='sr-only'>
          {labels.hex}
        </label>
        <Input
          id={id}
          data-slot='colour-hex'
          dir='ltr'
          spellCheck={false}
          autoComplete='off'
          maxLength={12}
          disabled={disabled}
          value={draft ?? shown}
          placeholder={placeholder}
          aria-invalid={wrong || undefined}
          aria-describedby={wrong ? `${id}-wrong` : undefined}
          className='font-code tabular-nums'
          onChange={e => {
            setDraft(e.target.value);
            setWrong(false);
          }}
          onBlur={() => commit(true)}
          onKeyDown={e => {
            if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
              e.preventDefault();
              commit(false);
            } else if (e.key === 'Escape' && draft !== null) {
              e.preventDefault();
              e.stopPropagation();
              restore();
            }
          }}
        />
        {Dropper ? (
          <Button
            type='button'
            variant='plain'
            size='icon'
            data-slot='colour-dropper'
            aria-label={labels.dropper}
            title={labels.dropper}
            disabled={disabled}
            onClick={async () => {
              try {
                const { sRGBHex } = await new Dropper().open();
                const hex = readHex(sRGBHex) ?? cssToHex(sRGBHex);
                if (hex) onCommit(hex);
              } catch {
                // Escape, or a press elsewhere: nothing was picked.
              }
            }}
          >
            <DropperIcon size={18} />
          </Button>
        ) : null}
      </div>
      {wrong ? (
        <p id={`${id}-wrong`} className='text-meta leading-[1.4] text-ink'>
          {labels.notHex}
        </p>
      ) : null}
    </div>
  );
}
