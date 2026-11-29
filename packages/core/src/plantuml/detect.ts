/**
 * Which kind of diagram an `@startuml` block holds. PlantUML has one
 * header for most of its types and tells them apart by what the lines
 * say; this does the same, by the words and arrows only one type uses.
 */
import type { Line } from './source';

/** The types read under `@startuml`, and those recognised and not read. */
export type UmlType =
  | 'sequence'
  | 'class'
  | 'activity'
  | 'state'
  | 'component'
  | 'deployment'
  | 'usecase'
  | 'er'
  | 'object'
  | 'timing'
  | 'activity-legacy'
  | 'gantt'
  | 'network'
  | 'salt'
  | 'json'
  | 'yaml'
  | 'archimate';

const ACTIVITY =
  /^(?:start|stop|detach|kill|fork(?:\s+again)?|end\s*fork|split(?:\s+again)?|end\s*split|repeat|endwhile|end\s*while|endif|end\s*if)$|^(?:#[^:]*)?:[^\n]*[;|<>/\]}]$|^(?:if|while|repeat\s+while|elseif|switch|case)\s*\(|^\|[^|]+\|[^|]*$|^partition\b/i;
const ACTIVITY_LEGACY = /\(\*\)|^===+\s*\w/;
const STATE =
  /\[\*\]|^state\s|^\[H\*?\]|<<(?:choice|fork|join|start|end|history|entryPoint|exitPoint|inputPin|outputPin|expansionInput|expansionOutput)>>/i;
const CROW = /(?:\|o|\|\||\}o|\}\|)(?:-+|\.+)|(?:-+|\.+)(?:o\||\|\||o\{|\|\{)/;
const ENTITY = /^entity\s+.*\{\s*$/i;
const CLASS =
  /^(?:abstract\s+class|abstract|class|enum|annotation|struct|exception|metaclass|stereotype|protocol|record|dataclass)\s+["\p{L}\p{N}_$]/iu;
const CLASS_LINK =
  /(?:<\||\|>|\*(?:-|\.)|(?:-|\.)\*|\bo(?:--|\.\.)|(?:--|\.\.)o\b|#(?:--|\.\.)|(?:--|\.\.)#|\+(?:--|\.\.)|(?:--|\.\.)\+)/;
const USECASE =
  /^(?:usecase|business\s+usecase)\b|^\((?!\))[^()]+\)|\s\((?!\))[^()]+\)(?:\s|$)|^actor\b.*\([^()]+\)|(?:-|\.)>?\s*\((?!\))[^()]+\)/i;
const ACTOR_NAME =
  /^(?:actor\/?|business\s+actor)\s+:|^:[^:]+:|(?:-|\.)>?\s*:[^:]+:\s*$/i;
const COMPONENT =
  /^(?:component|port|portin|portout)\b|^\[[^\]]+\]|\s\[[^\]]+\]|^\(\)\s/i;
const DEPLOYMENT =
  /^(?:node|artifact|cloud|folder|frame|storage|file|card|agent|stack|hexagon|person)\b/i;
const BOXES =
  /^(?:package|rectangle|database|queue|collections|namespace)\b.*\{\s*$/i;
const SEQUENCE =
  /^(?:participant|boundary|control|collections|activate|deactivate|autonumber|alt|opt|loop|par|par2|group|critical|break|ref\s+over|return|create|destroy|newpage|box\b|end\s+box|\.\.\.|\|\|\||==)|->>|^\S+\s*[-]+[>\\/]+[x o]?\s*\S+\s*:|^(?:\[|\?)/i;
const OBJECT = /^(?:object|map)\s+/i;
const TIMING = /^(?:robust|concise|clock|binary|analog)\s+|^@[-+]?\d|^@\w+$/i;
const GANTT =
  /^\[[^\]]+\]\s+(?:lasts|requires|starts|ends|happens|is\s+colored|as\s+\[)|^project\s+starts\b|^(?:saturday|sunday)\s+are\s+closed/i;
const NETWORK = /^nwdiag\s*\{/i;
const SALT = /^salt\b/i;
const JSON_BLOCK = /^json\s+/i;
const ARCHIMATE = /^archimate\b/i;

/** The type an `@startuml` block holds, by its lines. */
export function detectUml(lines: readonly Line[]): UmlType {
  const has = new Set<string>();
  let depthNote = false;
  let components = 0;
  let deployments = 0;
  for (const { text } of lines) {
    // What follows a colon is a message or a label, not syntax.
    const colon = text.indexOf(':', 1);
    const head =
      colon > 0 && !text.startsWith(':') ? text.slice(0, colon) : text;
    // A note's body is prose and says nothing about the type.
    if (depthNote) {
      if (/^end\s*note\b|^endnote\b|^end\s*[hr]note\b/i.test(text))
        depthNote = false;
      continue;
    }
    if (/^[hr]?note\b/i.test(text) && !text.includes(':')) {
      depthNote = true;
      continue;
    }
    if (/^[hr]?note\b/i.test(text)) continue;
    if (/^skinparam\b|^(?:title|header|footer|caption|legend)\b/i.test(text))
      continue;
    if (NETWORK.test(text)) has.add('network');
    if (SALT.test(text)) has.add('salt');
    if (GANTT.test(text)) has.add('gantt');
    if (JSON_BLOCK.test(text)) has.add('json');
    if (ARCHIMATE.test(text)) has.add('archimate');
    if (ACTIVITY_LEGACY.test(text)) has.add('activity-legacy');
    if (ACTIVITY.test(text)) has.add('activity');
    if (STATE.test(text)) has.add('state');
    if (CROW.test(head) || ENTITY.test(text)) has.add('er');
    if (CLASS.test(text)) has.add('class');
    if (/^interface\s/i.test(text)) has.add('class-link');
    if (CLASS_LINK.test(head)) has.add('class-link');
    if (OBJECT.test(text)) has.add('object');
    if (TIMING.test(text)) has.add('timing');
    // A sequence group's guard is in brackets, as a component is.
    if (
      /^(?:group|alt|else|loop|opt|par2?|break|critical|ref|box)\b/i.test(text)
    ) {
      if (SEQUENCE.test(text)) has.add('sequence');
      continue;
    }
    if (USECASE.test(head) || ACTOR_NAME.test(text)) has.add('usecase');
    if (COMPONENT.test(head)) {
      has.add('component');
      components++;
    }
    if (DEPLOYMENT.test(head)) {
      has.add('deployment');
      deployments++;
    }
    if (BOXES.test(text)) has.add('boxes');
    if (SEQUENCE.test(text)) has.add('sequence');
  }
  for (const t of ['network', 'salt', 'gantt', 'json', 'archimate'] as const)
    if (has.has(t)) return t;
  if (has.has('activity-legacy') && !has.has('activity'))
    return 'activity-legacy';
  if (has.has('timing') && !has.has('sequence')) return 'timing';
  if (has.has('activity')) return 'activity';
  if (has.has('state')) return 'state';
  if (has.has('er')) return 'er';
  // `<|--` and `*--` are lines of use case and component diagrams too.
  const boxes = ['usecase', 'component', 'deployment'].some(t => has.has(t));
  if (has.has('class') || (has.has('class-link') && !boxes)) return 'class';
  if (has.has('object')) return 'object';
  if (has.has('usecase')) return 'usecase';
  // Both are read alike; the one more of the lines speak of names it.
  if (has.has('component') || has.has('deployment'))
    return deployments > components ? 'deployment' : 'component';
  if (has.has('boxes') && !has.has('sequence')) return 'component';
  return 'sequence';
}
