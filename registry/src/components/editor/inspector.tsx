'use client';

import type { Id } from '@drawsmith/core';
import { useAbilities, useSelection } from '@drawsmith/react/edit';
import type * as React from 'react';
import type { ColorPickerProps } from '@/components/editor/colour-field';
import {
  composing,
  InspectorSection,
  useRead,
} from '@/components/editor/fields';
import {
  DiagramSections,
  DirectionField,
} from '@/components/editor/inspector-diagram';
import {
  ArrangeSection,
  GroupSection,
  LinkSection,
} from '@/components/editor/inspector-group';
import { KindSection } from '@/components/editor/inspector-kind';
import {
  AngleSection,
  Heading,
  IconField,
  LabelField,
  LabelPlaceSection,
  PlaceSection,
  RadiusField,
  ShapePicker,
  SharedShape,
} from '@/components/editor/inspector-node';
import { Allowed } from '@/components/editor/inspector-parts';
import {
  ColourSection,
  EndsSection,
  LineSection,
  TextSection,
} from '@/components/editor/inspector-style';
import { RowsSection } from '@/components/editor/rows-panel';
import { cn } from '@/lib/utils';

/** What `Inspector` takes. */
export interface InspectorProps
  extends Omit<React.ComponentProps<'div'>, 'children'> {
  /** A host's own colour picker, drawn in each colour field's popover
   *  under the swatches in place of the registry's `ColourPicker`. */
  colorPicker?: React.ComponentType<ColorPickerProps>;
  /** The sections, in place of the ones for the selection. */
  children?: React.ReactNode;
}

/**
 * The inspector, for the panels column: a panel for what is selected on
 * the canvas, or for the diagram when nothing is. What is selected and
 * its kind are its heading; then each section and field shows only when
 * the selection has it: the label, the shape drawn from its own node, the
 * rows of a table or a class as a grid, the place and size, the colours (each a row that opens swatches and a
 * picker) with how opaque it is drawn and the shadow it casts under
 * them, a node's link, the
 * text, the line with its arrowheads drawn, the corner radius where the
 * shape has one, and arranging; for one group or frame, after its name or
 * title, the choice of Group or Frame with its note (and for a frame
 * whether it is collapsed). With nothing selected, the
 * diagram's direction, background and grid. A value the selection does
 * not share reads as mixed and is never written back unless a new one is
 * typed or chosen. Typed values are set on Enter or on leaving the field
 * and Escape puts them back; every change is one undo step, and a run of
 * arrow-key steps on a number is one.
 */
export function Inspector({
  colorPicker,
  children,
  className,
  ...props
}: InspectorProps): React.JSX.Element {
  const { ids } = useSelection();
  const { readOnly } = useAbilities();
  return (
    <div
      data-slot='inspector'
      data-empty={ids.length === 0 || undefined}
      data-multiple={ids.length > 1 || undefined}
      className={cn('flex min-h-0 flex-col text-ui text-ink', className)}
      // Enter in a field ends its edit; keep the composition's own Enter.
      onKeyDownCapture={e => {
        if (e.key === 'Enter' && composing(e.nativeEvent)) e.stopPropagation();
      }}
      {...props}
    >
      <Heading ids={ids} />
      {/* A read-only editor shows every value and changes none. */}
      <Allowed on={!readOnly}>
        {children ?? <InspectorSections colorPicker={colorPicker} />}
      </Allowed>
    </div>
  );
}

/** For a selected region (a mind map or a sequence diagram on the
 *  canvas): the direction its rule draws it in. */
function RegionSection({ id }: { id: Id }): React.JSX.Element | null {
  const region = useRead(s => {
    const g = s.doc.groups?.find(x => x.id === id);
    return g?.layout !== undefined && g.layout.name !== 'stack';
  });
  if (!region) return null;
  return (
    <InspectorSection data-section='region'>
      <DirectionField id={id} />
    </InspectorSection>
  );
}

/**
 * The inspector's own sections for what is selected, or for the diagram
 * when nothing is, without its heading: what a host that gives the
 * inspector sections of its own can still offer, under a disclosure say.
 */
export function InspectorSections({
  colorPicker,
}: Pick<InspectorProps, 'colorPicker'>): React.JSX.Element {
  const { ids } = useSelection();
  const one = ids.length === 1 ? (ids[0] as Id) : null;
  if (ids.length === 0) return <DiagramSections colorPicker={colorPicker} />;
  return (
    <>
      {one ? (
        <InspectorSection data-section='label'>
          <LabelField key={one} id={one} />
          <ShapePicker />
          <RadiusField />
          <IconField colorPicker={colorPicker} />
        </InspectorSection>
      ) : (
        <SharedShape colorPicker={colorPicker} />
      )}
      {/* What a kind of the app's own adds comes after the label. */}
      <KindSection />
      {one ? <RowsSection key={`rows:${one}`} /> : null}
      {/* What a group is comes first: drawn as a frame or not. */}
      {one ? <GroupSection id={one} /> : null}
      {one ? <RegionSection key={`region:${one}`} id={one} /> : null}
      {one ? <PlaceSection key={`place:${one}`} id={one} /> : null}
      <AngleSection key={`angle:${ids.join()}`} ids={ids} />
      {one ? <LabelPlaceSection key={`label-place:${one}`} id={one} /> : null}
      <ColourSection colorPicker={colorPicker} />
      {one ? <LinkSection key={`link:${one}`} /> : null}
      <TextSection />
      <LineSection />
      {one ? <EndsSection /> : null}
      <ArrangeSection count={ids.length} />
    </>
  );
}
