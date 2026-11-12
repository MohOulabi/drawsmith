/* Extension registries a read-only page or a server uses. Commands, which
   change a document, are in `./commands` and reach hosts through
   `@drawsmith/core/edit`; nothing here may import them. */

export {
  createFormatRegistry,
  defaultFormatRegistry,
  detectFormat,
  type Format,
  type FormatRegistry,
  formatProblem,
  type ParseResult,
  registerFormat,
} from './formats';
export {
  createLayoutRegistry,
  defaultLayoutRegistry,
  type LayoutEngine,
  type LayoutOptions,
  type LayoutRegistry,
  type LayoutResult,
  layoutProblem,
  registerLayout,
} from './layouts';
export {
  createRegistries,
  defaultRegistries,
  installPlugin,
  type Plugin,
  type Registries,
} from './plugin';
export type { Named, Registry } from './registry';
export {
  createRuleRegistry,
  defaultRuleRegistry,
  type Finding,
  RULE_FAILED,
  type Rule,
  type RuleRegistry,
  type RuleReport,
  registerRule,
  ruleProblem,
  runRules,
} from './rules';
