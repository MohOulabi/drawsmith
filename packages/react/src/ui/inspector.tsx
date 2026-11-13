/* The inspector: a panel for whatever is selected, or for the diagram
   when nothing is. Every control is a value and a setter from the public
   hooks and commands, so a host can lay out its own from the same parts.
   A section, and a field in it, shows only when it would do something
   for the selection: `useStyle().values` holds just the fields the
   selected elements take. Every change is one undo step; arrow keys held
   in a number field make one step of the run. */

import {
  ARROW_HEADS,
  DIRECTIONS,
  FONT_KEYS,
  FONT_WEIGHTS,
  type Id,
  ROUTINGS,
} from '@drawsmith/core';
import {
  type AlignEdge,
  align,
  type Box,
  type Command,
  distribute,
  editorGrid,
  GRID_SIZE_MAX,
  GRID_SIZE_MIN,
  type GridStyle,
  lookup,
  moveBy,
  type RunOptions,
  relabel,
  renameGroup,
  resize,
  type StylePatch,
  setBackground,
  setCollapsed,
  setDirection,
  setGrid,
  setGridSize,
  setHidden,
} from '@drawsmith/core/edit';
import {
  useBox,
  useBoxes,
  useCommands,
  useDiagramStore,
  useFontFamilies,
  useIcons,
  useLabels,
  useSelection,
  useShapes,
  useStyle,
  useStyleDefaults,
} from '@drawsmith/react/edit';
import {
  type ComponentType,
  type CSSProperties,
  type ReactElement,
  type ReactNode,
  useCallback,
  useRef,
} from 'react';
import {
  type ColorPickerProps,
  InspectorField,
  InspectorNumber,
  InspectorSelect,
  InspectorSwatches,
  InspectorText,
  InspectorToggle,
} from './fields';
import { UiIcon, type UiIconName } from './icons';
import { useUiLabels } from './labels';
import { classOf, dataOf, type PartClassName } from './parts';
import { allSelected, useRead } from './read';
import { Toolbar } from './toolbar';

/** Does `act` as one undo step; with `continued`, as part of the step this
 *  hook made last, when nothing has changed since. */
type Step = (continued: boolean, act: (options?: RunOptions) => void) => void;

function useStep(): Step {
  const store = useDiagramStore();
  const last = useRef(-1);
  return useCallback(
    (continued, act) => {
      const version = store.getState().version;
      act(
        continued && version === last.current
          ? { merge: true, ifVersion: version }
          : undefined
      );
      last.current = store.getState().version;
    },
    [store]
  );
}

/** Runs a command as one undo step; with `continued`, as part of the step
 *  this hook made last, when nothing has changed since. */
type Run = <A>(command: Command<A>, args: A, continued?: boolean) => void;

function useRun(): Run {
  const store = useDiagramStore();
  const step = useStep();
  return useCallback(
    <A,>(command: Command<A>, args: A, continued = false) =>
      step(continued, options => store.run(command, args, options)),
    [store, step]
  );
}

/** A style change to the selection, through `useStyle`, with a run of
 *  arrow-key steps as one undo step. */
function useSetStyle(): (patch: StylePatch, continued?: boolean) => void {
  const { setStyle } = useStyle();
  const step = useStep();
  return (patch, continued = false) =>
    step(continued, options => setStyle(patch, options));
}

/** A default as a field shows it while unset. */
function shown(value: number | string | undefined): string | undefined {
  return value === undefined ? undefined : String(value);
}

/** Props of `Inspector.Section`. */
export interface InspectorSectionProps {
  /** The section's heading. */
  label: string;
  children?: ReactNode;
  className?: string;
}

/** Fields that belong together, under a heading. */
function InspectorSection(props: InspectorSectionProps): ReactElement {
  return (
    <fieldset className={classOf('drawsmith-ui-section', props.className, {})}>
      <legend className='drawsmith-ui-section-title'>{props.label}</legend>
      {props.children}
    </fieldset>
  );
}

/** The label or title of the one selected element, and the text style of
 *  the selection. */
function TextSection(props: { id: Id | null }): ReactElement | null {
  const { id } = props;
  const words = useUiLabels();
  const { values } = useStyle();
  const defaults = useStyleDefaults();
  const run = useRun();
  const set = useSetStyle();
  const kind = useRead(s => (id ? lookup(s.doc, id)?.kind : undefined));
  const label = useRead(s => (id ? (lookup(s.doc, id)?.el.label ?? '') : ''));
  // The font set's families after the theme's keys.
  const families = useFontFamilies().filter(f => !f.bundled);
  if (!kind && !('font' in values)) return null;
  return (
    <InspectorSection label={words.sectionText}>
      {id && kind === 'group' ? (
        <InspectorText
          label={words.title}
          value={label}
          onCommit={text => run(renameGroup, { id, label: text })}
        />
      ) : id && kind ? (
        <InspectorText
          multiline
          label={words.label}
          value={label}
          onCommit={text => run(relabel, { id, label: text })}
        />
      ) : null}
      {'font' in values ? (
        <InspectorSelect
          label={words.font}
          value={values.font ?? null}
          none={words.byDefault}
          options={[
            ...FONT_KEYS.map(k => ({ value: k, label: words.fontName(k) })),
            ...families.map(f => ({ value: f.value, label: f.family })),
          ]}
          onChange={font => set({ font })}
        />
      ) : null}
      {'fontSize' in values ? (
        <InspectorNumber
          label={words.fontSize}
          value={values.fontSize ?? null}
          placeholder={shown(defaults.fontSize)}
          min={1}
          max={1000}
          clearable
          onCommit={(fontSize, more) => set({ fontSize }, more)}
        />
      ) : null}
      {'fontWeight' in values ? (
        <InspectorSelect
          label={words.fontWeight}
          value={values.fontWeight ?? null}
          none={words.byDefault}
          options={FONT_WEIGHTS.map(w => ({
            value: w,
            label: words.weightName(w),
          }))}
          onChange={fontWeight => set({ fontWeight })}
        />
      ) : null}
    </InspectorSection>
  );
}

/** The shape of the selected nodes, their icon and their corners. */
function ShapeSection(): ReactElement | null {
  const words = useUiLabels();
  const labels = useLabels();
  const { values } = useStyle();
  const defaults = useStyleDefaults();
  const set = useSetStyle();
  const shapes = useShapes();
  const icons = useIcons();
  const hasIcon = 'icon' in values && icons.sets.length > 0;
  if (!('shape' in values) && !hasIcon && !('radius' in values)) return null;
  const shape = values.shape === null ? 'rect' : values.shape;
  const options = shapes.map(s => ({
    value: s.name as string,
    label: s.label,
  }));
  if (typeof shape === 'string' && !options.some(o => o.value === shape))
    options.unshift({ value: shape, label: labels.shape(shape) });
  const names = [...new Set(icons.sets.flatMap(s => s.names))];
  return (
    <InspectorSection label={words.sectionShape}>
      {shape !== undefined ? (
        <InspectorSelect
          label={words.shape}
          value={shape}
          options={options}
          onChange={name => {
            if (name !== null) set({ shape: name as StylePatch['shape'] });
          }}
        />
      ) : null}
      {hasIcon ? (
        <InspectorSelect
          label={words.icon}
          value={values.icon ?? null}
          none={words.noIcon}
          options={names.map(n => ({ value: n, label: n }))}
          onChange={name => icons.setIcon(name)}
        />
      ) : null}
      {'radius' in values ? (
        <InspectorNumber
          label={words.radius}
          value={values.radius ?? null}
          placeholder={shown(defaults.radius)}
          min={0}
          clearable
          onCommit={(radius, more) => set({ radius }, more)}
        />
      ) : null}
    </InspectorSection>
  );
}

/** Fill, outline or line, and text colour, as swatches of the theme's
 *  palette with the host's picker beside them. */
function ColorSection(props: {
  colorPicker: ComponentType<ColorPickerProps> | undefined;
}): ReactElement | null {
  const words = useUiLabels();
  const { values } = useStyle();
  const set = useSetStyle();
  const fields = (
    [
      ['fill', words.fill],
      ['color', words.stroke],
      ['textColor', words.textColor],
    ] as const
  ).filter(([key]) => key in values);
  if (fields.length === 0) return null;
  return (
    <InspectorSection label={words.sectionColor}>
      {fields.map(([key, label]) => (
        <InspectorSwatches
          key={key}
          label={label}
          value={values[key] ?? null}
          colorPicker={props.colorPicker}
          onChange={color => set({ [key]: color })}
        />
      ))}
    </InspectorSection>
  );
}

/** Line width and dash, and for edges the routing and the markers. */
function LineSection(): ReactElement | null {
  const words = useUiLabels();
  const { values } = useStyle();
  const defaults = useStyleDefaults();
  const set = useSetStyle();
  const heads = ARROW_HEADS.map(h => ({ value: h, label: words.headName(h) }));
  if (!('strokeWidth' in values) && !('dash' in values)) return null;
  return (
    <InspectorSection label={words.sectionLine}>
      {'strokeWidth' in values ? (
        <InspectorNumber
          label={words.strokeWidth}
          value={values.strokeWidth ?? null}
          placeholder={shown(defaults.strokeWidth)}
          min={0}
          max={100}
          clearable
          onCommit={(strokeWidth, more) => set({ strokeWidth }, more)}
        />
      ) : null}
      {'dash' in values ? (
        <InspectorToggle
          label={words.dashed}
          value={values.dash ?? null}
          onChange={dash => set({ dash: dash || null })}
        />
      ) : null}
      {'routing' in values ? (
        <InspectorSelect
          label={words.routing}
          value={values.routing ?? null}
          none={words.byDefault}
          options={ROUTINGS.map(r => ({
            value: r,
            label: words.routingName(r),
          }))}
          onChange={routing => set({ routing })}
        />
      ) : null}
      {'fromHead' in values ? (
        <InspectorSelect
          label={words.fromHead}
          value={values.fromHead ?? null}
          none={words.byDefault}
          options={heads}
          onChange={fromHead => set({ fromHead })}
        />
      ) : null}
      {'toHead' in values ? (
        <InspectorSelect
          label={words.toHead}
          value={values.toHead ?? null}
          none={words.byDefault}
          options={heads}
          onChange={toHead => set({ toHead })}
        />
      ) : null}
    </InspectorSection>
  );
}

const PLACE = ['x', 'y', 'w', 'h'] as const;

/** Where one node or frame is and how big: the document's own numbers
 *  where it has them, else where the canvas drew it. */
function PlaceSection(props: { id: Id }): ReactElement | null {
  const { id } = props;
  const words = useUiLabels();
  const run = useRun();
  const drawn = useBox(id);
  // Read apart: the element is the store's own object, so it compares the
  // same until it changes.
  const kind = useRead(s => lookup(s.doc, id)?.kind);
  const found = useRead(s => lookup(s.doc, id)?.el);
  if (!found || !kind || kind === 'edge') return null;
  const el = found as { x?: number; y?: number; w?: number; h?: number };
  const x = el.x ?? drawn?.x;
  const y = el.y ?? drawn?.y;
  const w = el.w ?? drawn?.w;
  const h = el.h ?? drawn?.h;
  if (x === undefined || y === undefined || w === undefined || h === undefined)
    return null;
  const box: Box = { x, y, w, h };
  const place = (key: (typeof PLACE)[number], v: number, more: boolean) => {
    const next = { ...box, [key]: v };
    if (
      (key === 'x' || key === 'y') &&
      (kind === 'group' || el.x !== undefined)
    )
      run(moveBy, { ids: [id], by: { x: next.x - x, y: next.y - y } }, more);
    else run(resize, { id, box: next }, more);
  };
  const names = { x: words.x, y: words.y, w: words.width, h: words.height };
  return (
    <InspectorSection label={words.sectionPlace} className='drawsmith-ui-place'>
      {PLACE.map(key => (
        <InspectorNumber
          key={key}
          label={names[key]}
          value={box[key]}
          {...(key === 'w' || key === 'h' ? { min: 1 } : {})}
          onCommit={(v, more) => {
            if (v !== null) place(key, v, more);
          }}
        />
      ))}
    </InspectorSection>
  );
}

const ALIGN: readonly AlignEdge[] = [
  'left',
  'center',
  'right',
  'top',
  'middle',
  'bottom',
];

/** Align and space evenly (when there are enough to), to front and to
 *  back, lock and hide. */
function ArrangeSection(props: { count: number }): ReactElement {
  const { count } = props;
  const words = useUiLabels();
  const run = useRun();
  const registered = new Set(useCommands().map(c => c.name));
  const hidden = useRead(s => allSelected(s, 'hidden'));
  // Boxes as drawn, so nodes whose place is layout's count too.
  const drawn = useBoxes(useSelection().ids);
  const boxes = (): Record<Id, Box> => ({ ...drawn });
  const button = (name: string, icon: UiIconName) =>
    registered.has(name) ? (
      <Toolbar.Button command={name} icon={<UiIcon name={icon} />} />
    ) : null;
  return (
    <InspectorSection label={words.groupArrange}>
      <Toolbar label={words.groupArrange} className='drawsmith-ui-arrange'>
        {count >= 2
          ? ALIGN.map(edge => (
              <Toolbar.Item
                key={edge}
                label={words.alignName(edge)}
                icon={
                  <UiIcon
                    name={
                      `align${edge.charAt(0).toUpperCase()}${edge.slice(1)}` as UiIconName
                    }
                  />
                }
                onClick={() => run(align, { edge, boxes: boxes() })}
              />
            ))
          : null}
        {count >= 3
          ? (['h', 'v'] as const).map(axis => (
              <Toolbar.Item
                key={axis}
                label={words.distributeName(axis)}
                icon={
                  <UiIcon name={axis === 'h' ? 'spaceAcross' : 'spaceDown'} />
                }
                onClick={() => run(distribute, { axis, boxes: boxes() })}
              />
            ))
          : null}
        {button('bringToFront', 'front')}
        {button('sendToBack', 'back')}
        {registered.has('setLocked') ? (
          <Toolbar.Button command='setLocked' />
        ) : null}
        <Toolbar.Item
          label={hidden ? words.show : words.hide}
          icon={<UiIcon name={hidden ? 'show' : 'hide'} />}
          onClick={() => run(setHidden, { hidden: !hidden })}
        />
      </Toolbar>
    </InspectorSection>
  );
}

/** Whether a drawn frame is collapsed. */
function FrameSection(props: { id: Id }): ReactElement | null {
  const { id } = props;
  const words = useUiLabels();
  const run = useRun();
  const frame = useRead(s => {
    const found = lookup(s.doc, id);
    return found?.kind === 'group' && found.el.frame !== false
      ? found.el.collapsed === true
      : undefined;
  });
  if (frame === undefined) return null;
  return (
    <InspectorSection label={words.sectionFrame}>
      <InspectorToggle
        label={words.collapsed}
        value={frame}
        onChange={collapsed => run(setCollapsed, { ids: [id], collapsed })}
      />
    </InspectorSection>
  );
}

const GRIDS: readonly GridStyle[] = ['none', 'dots', 'lines'];

/** With nothing selected: the diagram's direction, background and grid,
 *  with the grid's size while it is shown. */
function DiagramSection(props: {
  colorPicker: ComponentType<ColorPickerProps> | undefined;
}): ReactElement {
  const words = useUiLabels();
  const run = useRun();
  const direction = useRead(s => s.doc.direction ?? 'TB');
  const background = useRead(s => s.doc.background ?? null);
  const grid = useRead(s => editorGrid(s.doc).style);
  const gridSize = useRead(s => editorGrid(s.doc).size);
  return (
    <InspectorSection label={words.sectionDiagram}>
      <InspectorSelect
        label={words.direction}
        value={direction}
        options={DIRECTIONS.map(d => ({
          value: d,
          label: words.directionName(d),
        }))}
        onChange={d => {
          if (d) run(setDirection, { direction: d });
        }}
      />
      <InspectorSwatches
        label={words.background}
        value={background}
        colorPicker={props.colorPicker}
        onChange={color => run(setBackground, { color })}
      />
      <InspectorSelect
        label={words.grid}
        value={grid}
        options={GRIDS.map(g => ({ value: g, label: words.gridName(g) }))}
        onChange={g => {
          if (g) run(setGrid, { grid: g });
        }}
      />
      {grid === 'none' ? null : (
        <InspectorNumber
          label={words.gridSize}
          value={gridSize}
          min={GRID_SIZE_MIN}
          max={GRID_SIZE_MAX}
          onCommit={(size, more) => {
            if (size !== null) run(setGridSize, { size }, more);
          }}
        />
      )}
    </InspectorSection>
  );
}

/** Props of `Inspector.Defaults`. */
export interface InspectorDefaultsProps {
  /** A host's own colour picker, drawn beside each set of swatches. */
  colorPicker?: ComponentType<ColorPickerProps> | undefined;
}

/** The default sections for the selection, or the diagram's with nothing
 *  selected. */
function InspectorDefaults(props: InspectorDefaultsProps): ReactElement {
  const { ids } = useSelection();
  const picker = props.colorPicker;
  if (ids.length === 0) return <DiagramSection colorPicker={picker} />;
  const one = ids.length === 1 ? (ids[0] as Id) : null;
  return (
    <>
      <TextSection id={one} />
      <ShapeSection />
      <ColorSection colorPicker={picker} />
      <LineSection />
      {one ? <PlaceSection id={one} /> : null}
      <ArrangeSection count={ids.length} />
      {one ? <FrameSection id={one} /> : null}
    </>
  );
}

/** The state of the inspector, for `className` and `data-*`. */
export interface InspectorState {
  /** Nothing is selected, so it shows the diagram. */
  readonly empty: boolean;
  /** More than one element is selected. */
  readonly multiple: boolean;
}

/** Props of `Inspector`. */
export interface InspectorProps {
  /** The sections. Absent: the default ones for the selection. */
  children?: ReactNode;
  /** A host's own colour picker for the default sections, given each
   *  colour's value and setter. The kit ships swatches only. */
  colorPicker?: ComponentType<ColorPickerProps>;
  /** The accessible name. Absent: the kit's `inspector` label. */
  label?: string;
  className?: PartClassName<InspectorState>;
  style?: CSSProperties;
}

/**
 * A panel for what is selected on the canvas under the same `EditorRoot`, or
 * for the diagram when nothing is. With no children it shows the default
 * sections that apply; with children, those, built from
 * `Inspector.Section`, `Inspector.Field` and the controls
 * (`Inspector.Text`, `Number`, `Select`, `Toggle`, `Swatches`), each a
 * value and a setter, or `Inspector.Defaults`.
 */
function InspectorRoot(props: InspectorProps): ReactElement {
  const words = useUiLabels();
  const { ids } = useSelection();
  const state: InspectorState = {
    empty: ids.length === 0,
    multiple: ids.length > 1,
  };
  return (
    <section
      aria-label={props.label ?? words.inspector}
      className={classOf('drawsmith-ui-inspector', props.className, state)}
      {...dataOf(state)}
      style={props.style}
    >
      {props.children ?? <InspectorDefaults colorPicker={props.colorPicker} />}
    </section>
  );
}

/** The inspector and its parts. */
export const Inspector: typeof InspectorRoot & {
  Section: typeof InspectorSection;
  Field: typeof InspectorField;
  Text: typeof InspectorText;
  Number: typeof InspectorNumber;
  Select: typeof InspectorSelect;
  Toggle: typeof InspectorToggle;
  Swatches: typeof InspectorSwatches;
  Defaults: typeof InspectorDefaults;
} = Object.assign(InspectorRoot, {
  Section: InspectorSection,
  Field: InspectorField,
  Text: InspectorText,
  Number: InspectorNumber,
  Select: InspectorSelect,
  Toggle: InspectorToggle,
  Swatches: InspectorSwatches,
  Defaults: InspectorDefaults,
});
