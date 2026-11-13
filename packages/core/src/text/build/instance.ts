// A static instance of a variable font, made with HarfBuzz's subsetter
// (`harfbuzz-subset.wasm`, which ships with `harfbuzzjs`): every axis
// pinned, everything else kept. A strict renderer such as resvg draws a
// variable font at its default instance whatever weight is asked for, so
// a PNG of a face at another weight needs the face as a file of its own.

/** The exports of `harfbuzz-subset.wasm` the instancer calls. */
export interface HbSubsetExports {
  memory: { buffer: ArrayBuffer };
  malloc(size: number): number;
  free(pointer: number): void;
  hb_blob_create(
    data: number,
    length: number,
    mode: number,
    user: number,
    destroy: number
  ): number;
  hb_blob_destroy(blob: number): void;
  hb_blob_get_data(blob: number, length: number): number;
  hb_blob_get_length(blob: number): number;
  hb_face_create(blob: number, index: number): number;
  hb_face_destroy(face: number): void;
  hb_face_reference_blob(face: number): number;
  hb_subset_input_create_or_fail(): number;
  hb_subset_input_destroy(input: number): void;
  hb_subset_input_keep_everything(input: number): void;
  hb_subset_input_pin_axis_location(
    input: number,
    face: number,
    tag: number,
    value: number
  ): number;
  hb_subset_or_fail(face: number, input: number): number;
}

function tagNumber(tag: string): number {
  return (
    ((tag.charCodeAt(0) << 24) |
      (tag.charCodeAt(1) << 16) |
      (tag.charCodeAt(2) << 8) |
      tag.charCodeAt(3)) >>>
    0
  );
}

/**
 * The sfnt of a variable font with its axes pinned (`{ wght: 700 }`; an
 * axis not named keeps its default), as a static font. Throws when the
 * subsetter refuses, as it does for a font that is not variable along an
 * axis named.
 */
export function instanceFont(
  hb: HbSubsetExports,
  sfnt: Uint8Array,
  axes: Readonly<Record<string, number>>
): Uint8Array {
  const at = hb.malloc(sfnt.length);
  new Uint8Array(hb.memory.buffer).set(sfnt, at);
  // mode 2: HarfBuzz may write to the copy it is given, which it owns
  const blob = hb.hb_blob_create(at, sfnt.length, 2, 0, 0);
  const face = hb.hb_face_create(blob, 0);
  hb.hb_blob_destroy(blob);
  const input = hb.hb_subset_input_create_or_fail();
  try {
    if (!input) throw new Error('the subsetter could not start');
    hb.hb_subset_input_keep_everything(input);
    for (const [tag, value] of Object.entries(axes))
      if (
        !hb.hb_subset_input_pin_axis_location(
          input,
          face,
          tagNumber(tag),
          value
        )
      )
        throw new Error(`the font has no ${tag} axis to set to ${value}`);
    const out = hb.hb_subset_or_fail(face, input);
    if (!out) throw new Error('the subsetter could not make the instance');
    const data = hb.hb_face_reference_blob(out);
    const bytes = new Uint8Array(hb.memory.buffer)
      .subarray(
        hb.hb_blob_get_data(data, 0),
        hb.hb_blob_get_data(data, 0) + hb.hb_blob_get_length(data)
      )
      .slice();
    hb.hb_blob_destroy(data);
    hb.hb_face_destroy(out);
    return bytes;
  } finally {
    if (input) hb.hb_subset_input_destroy(input);
    hb.hb_face_destroy(face);
    hb.free(at);
  }
}
