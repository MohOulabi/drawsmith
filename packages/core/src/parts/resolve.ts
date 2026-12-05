import type { Kind } from '../kinds/kind';
import { kindListProblems } from '../kinds/problems';
import { shapesWithKinds } from '../kinds/shapes';
import {
  type DefinitionsError,
  definitionsError,
  type ShapeRegistry,
  shapeRegistry,
} from '../shapes/registry';
import type { ShapeDefinition } from '../shapes/types';
import {
  type LayoutEngine,
  type LayoutRegistry,
  layoutRegistry,
} from './layouts';
import { type Rule, type RuleRegistry, ruleRegistry } from './rules';

/** The lists of a host's own definitions a reading consumer takes. @internal */
export interface DefinitionLists {
  readonly shapes?: readonly ShapeDefinition[] | undefined;
  readonly layouts?: readonly LayoutEngine[] | undefined;
  readonly kinds?: readonly Kind[] | undefined;
  readonly rules?: readonly Rule[] | undefined;
}

/** The registries the engine's steps look parts up in. @internal */
export interface Registries {
  readonly shapes: ShapeRegistry;
  readonly layouts: LayoutRegistry;
  readonly rules: RuleRegistry;
}

/**
 * The registries for a host's lists of definitions, each the built-ins (shapes
 * have them) followed by the host's own, the shapes with those its kinds
 * bring after them (`shapesWithKinds`). Each list is made into its
 * registry once: the same arrays give the same registries, so a consumer
 * may call this on every drawing. Every list is checked before anything
 * is made, and when any cannot be used this throws one error naming every
 * problem in every list (`shapes[1]: outline must be a function`), and
 * nothing is used.
 * @internal
 */
export function registriesOf(lists: DefinitionLists): Registries {
  const problems: string[] = [];
  /** A list's registry, made once; its problems join the others. */
  const take = <R>(make: () => R): R | undefined => {
    try {
      return make();
    } catch (error) {
      problems.push(...((error as Partial<DefinitionsError>).problems ?? []));
      return undefined;
    }
  };
  // Kinds are read from their list as given, so there is no registry to
  // make: the list is only checked. The shapes they bring join the
  // host's, once they can be used.
  const kindIssues = kindListProblems(lists.kinds);
  const shapes = take(() =>
    shapeRegistry(
      kindIssues.length > 0
        ? lists.shapes
        : shapesWithKinds(lists.shapes, lists.kinds)
    )
  );
  const layouts = take(() => layoutRegistry(lists.layouts));
  const rules = take(() => ruleRegistry(lists.rules));
  problems.push(...kindIssues);
  if (!shapes || !layouts || !rules || problems.length > 0)
    throw definitionsError(problems);
  return { shapes, layouts, rules };
}
