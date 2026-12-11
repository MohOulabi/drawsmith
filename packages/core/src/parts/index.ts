/* A host's own definitions as a read-only page or a server uses them: layouts and
   rules, given as lists, and the registries the engine's steps look them
   up in. Commands, which change a document, are in `./commands` and reach
   hosts through `@drawsmith/core/edit`; nothing here may import them. */

export {
  type DefaultLayout,
  type HostLayouts,
  type HostShapes,
  type LayoutEditing,
  type LayoutEngine,
  type LayoutEngineNote,
  type LayoutOptions,
  type LayoutRegistry,
  type LayoutResult,
  layoutListProblems,
  layoutProblem,
  layoutRegistry,
} from './layouts';
export type { Named, Registry } from './registry';
export { type DefinitionLists, type Registries, registriesOf } from './resolve';
export {
  type Finding,
  RULE_FAILED,
  type Rule,
  type RuleRegistry,
  type RuleReport,
  type RunRulesOptions,
  ruleListProblems,
  ruleProblem,
  ruleRegistry,
  runRules,
} from './rules';
