/**
 * Mermaid's `architecture-beta` icon names that are not built-in names, and
 * the built-in each is drawn with. Mermaid's other names (`cloud`,
 * `database`, `server`) are built-in names already, so a diagram imported
 * from Mermaid, which keeps its icon names as written, draws with the
 * built-in set. Names from icon packs registered with Mermaid (such as
 * `logos:aws-lambda`) need a host set made from that pack.
 */
export const MERMAID_ICON_ALIASES: Readonly<Record<string, string>> = {
  disk: 'storage',
  internet: 'globe',
};
