/**
 * The string formats the schema checks. Each is a plain regular expression so
 * that it also appears, unchanged, as a `pattern` in the JSON Schema.
 */

/** `#rgb`, `#rrggbb` or `#rrggbbaa`. Hex only, never arbitrary CSS, so a
 *  colour cannot smuggle in `url(...)` or `var(...)`. */
export const HEX_COLOR_RE: RegExp =
  /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;

/** `custom:<name>` for a shape or layout of the host's own. */
export const CUSTOM_NAME_RE: RegExp =
  /^custom:[A-Za-z0-9][A-Za-z0-9._:/-]{0,63}$/;

/** An icon key: a built-in name or a host set's `prefix:name`. */
export const ICON_RE: RegExp = /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,63}$/;

/** A port name: letters, digits, `_`, `.` or `-`, not starting with `.` or
 *  `-`, and not `auto` (leave the port out instead). Side names also match,
 *  and mean the side. The length limit is `LIMITS.portNameLength`. */
export const PORT_NAME_RE: RegExp = /^(?!auto$)[A-Za-z0-9_][A-Za-z0-9_.-]*$/;

/** A host font family or family list (`"IBM Plex Sans", sans-serif`), in
 *  any script (`Noto Naskh Arabic`, `خط النسخ`, `源ノ角ゴシック`, `M+ 1p`).
 *  Letters, marks and digits of any script, spaces, the quotes and commas a
 *  list needs, and `. _ - & + # @`; nothing that could end a CSS
 *  declaration or an SVG attribute's markup (no `;`, braces, parentheses,
 *  so no `url(`, angle brackets, backslashes or control characters).
 *  Renderers still escape it. */
export const FONT_FAMILY_RE: RegExp =
  /^[\p{L}\p{N}"'][\p{L}\p{M}\p{N} ,'"._&+#@-]{0,127}$/u;

/** A link: `http:`, `https:` or `mailto:` (lower case), or a reference with no
 *  scheme at all (`/docs`, `#top`, `?q=1`, `./a`, `page.html`). Any other
 *  scheme, such as `javascript:`, is refused, and so are spaces and control
 *  characters, which browsers strip before reading the scheme. */
export const LINK_RE: RegExp =
  /^(?:(?:https?|mailto):|(?![A-Za-z][A-Za-z0-9+.-]*:))[^\p{Cc}\p{Z}]+$/u;
