import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  BUILTIN_SHAPES,
  DEFAULT_CORNERS,
  shapePorts,
  shapeRegistry,
  withCorners,
} from '@drawsmith/core';
import { ABILITY_COMMANDS } from '@drawsmith/core/edit';
import { shapePreview, svgElementToString } from '@drawsmith/core/svg';
import {
  DEFAULT_THEME,
  shadowLooks,
  themeVariables,
} from '@drawsmith/core/theme';
import { BUILTIN_ICONS } from '@drawsmith/icons/all';
import type { ReactNode } from 'react';
import type { CommandInfo, ExportInfo, FieldInfo } from '~/lib/reference/api';
import { recorded } from '~/lib/reference/data';

/* What the declarations say is read once before the build into the
   reference data (`scripts/reference-data.ts`), so no page worker loads
   a compiler program of its own. */
const readCommands = (): CommandInfo[] => recorded('commands');
const readFunctions = (types: string): ExportInfo[] => recorded('hooks', types);
const readUnexported = (types: string): string[] => recorded('inside', types);
const readInterface = (types: string, name: string): FieldInfo[] =>
  recorded('interface', types, name);

import { CODE_LISTS, readCodes } from '~/lib/reference/codes';
import { commentAbove } from '~/lib/reference/comments';
import { linkFor } from '~/lib/reference/names';
import {
  FORMAT_SECTIONS,
  HOOK_ENTRIES,
  type JsonSchema,
  VALUE_TYPES,
} from '~/lib/reference/sections';
import {
  Paragraphs as PlainParagraphs,
  Words as PlainWords,
  refId,
} from '~/lib/reference/words';

/** A comment's words, each code name with an entry linked to it. */
function Words({ text }: { text: string }) {
  return <PlainWords text={text} link={code => linkFor(code)} />;
}

/** A comment's paragraphs, linked as `Words` links. */
function Paragraphs({ text }: { text: string }) {
  return <PlainParagraphs text={text} link={code => linkFor(code)} />;
}

/** The repository's root, from the site's folder. */
const ROOT = join(process.cwd(), '..');

/* ------------------------------------------------- the document format */

/** The JSON Schema of the document, as the package publishes it. */
function schema(): JsonSchema {
  return JSON.parse(
    readFileSync(join(ROOT, 'packages/core/dist/schema.json'), 'utf8')
  ) as JsonSchema;
}

/** A field's type, in a few words, with value types linked. */
function typeOf(field: JsonSchema): ReactNode {
  if (field.$ref) {
    const name = field.$ref.replace('#/$defs/', '');
    const section = FORMAT_SECTIONS.find(s => s.def === name);
    const href = section
      ? `#${section.id}`
      : VALUE_TYPES.includes(name)
        ? `#${refId('value', name)}`
        : undefined;
    return href ? <a href={href}>{name}</a> : <code>{name}</code>;
  }
  if (field.const !== undefined)
    return <code>{JSON.stringify(field.const)}</code>;
  if (field.enum)
    return field.enum.map((v, i) => (
      <span key={String(v)}>
        {i > 0 ? ', ' : null}
        <code>{String(v)}</code>
      </span>
    ));
  if (field.anyOf)
    return field.anyOf.map((part, i) => (
      <span key={JSON.stringify(part)}>
        {i > 0 ? ' or ' : null}
        {typeOf(part)}
      </span>
    ));
  if (field.type === 'array' && field.items)
    return <>a list of {typeOf(field.items)}</>;
  if (field.pattern)
    return (
      <>
        text matching <code>{field.pattern}</code>
      </>
    );
  return <code>{String(field.type ?? 'any')}</code>;
}

/** The fields of one object of the format, one row each. */
function FieldTable({
  section,
  of,
  required,
}: {
  section: string;
  of: Record<string, JsonSchema>;
  required: readonly string[];
}) {
  return (
    <div className='table-wrap'>
      <table className='reference-table'>
        <thead>
          <tr>
            <th scope='col'>Field</th>
            <th scope='col'>Type</th>
            <th scope='col'>What it is, and its default</th>
          </tr>
        </thead>
        <tbody>
          {Object.entries(of).map(([name, field]) => (
            <tr key={name} id={refId('field', section, name)}>
              <td>
                <code>{name}</code>
                {required.includes(name) ? (
                  <span className='reference-tag'>required</span>
                ) : null}
              </td>
              <td>{typeOf(field)}</td>
              <td>
                <Words text={field.description ?? ''} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Every field of the document, of a node, an edge and a group, and of
 *  their styles, with its type and its default, from the JSON Schema. */
export function FormatReference() {
  const s = schema();
  const defs = s.$defs ?? {};
  return (
    <>
      <section>
        <h2 id='the-rules'>The rules for the whole document</h2>
        <Paragraphs text={s.description ?? ''} />
      </section>
      {FORMAT_SECTIONS.map(section => {
        const def = section.def ? defs[section.def] : s;
        return (
          <section key={section.id}>
            <h2 id={section.id}>{section.title}</h2>
            {section.def && def?.description ? (
              <p>
                <Words text={def.description} />
              </p>
            ) : null}
            <FieldTable
              section={section.id}
              of={def?.properties ?? {}}
              required={def?.required ?? []}
            />
          </section>
        );
      })}
      <section>
        <h2 id='values'>Values</h2>
        <p>The value types the fields above name.</p>
        <dl className='reference-values'>
          {VALUE_TYPES.map(name => {
            const def = defs[name] ?? {};
            return (
              <div key={name} id={refId('value', name)}>
                <dt>
                  <code>{name}</code>
                </dt>
                <dd>
                  <p>
                    <Words text={def.description ?? ''} />
                  </p>
                  <p>{typeOf(def)}</p>
                </dd>
              </div>
            );
          })}
        </dl>
      </section>
    </>
  );
}

/* ------------------------------------------------------- the commands */

/** The switch that governs a command, or none. */
function abilityOf(name: string): string | undefined {
  for (const [ability, names] of Object.entries(ABILITY_COMMANDS))
    if ((names as readonly string[]).includes(name)) return ability;
  return undefined;
}

/** Every built-in command by name, its arguments and the switch that
 *  governs it, from the published declarations. */
export function CommandReference() {
  const commands = readCommands();
  return (
    <div className='reference-list'>
      {commands.map(command => {
        const ability = abilityOf(command.name);
        return (
          <section
            key={command.name}
            id={refId('command', command.name)}
            className='reference-item'
          >
            <h3>
              <code>{command.name}</code>
            </h3>
            <p className='reference-meta'>
              {ability ? (
                <>
                  Governed by <code>{ability}</code>
                </>
              ) : (
                'Governed by no switch, only by read-only'
              )}
              {command.argsType ? (
                <>
                  {' · '}takes <code>{command.argsType}</code>
                </>
              ) : null}
            </p>
            <p>
              <Words text={command.about} />
            </p>
            {command.args.length ? (
              <ul className='reference-fields'>
                {command.args.map(arg => (
                  <li key={arg.name}>
                    <code>
                      {arg.name}
                      {arg.optional ? '?' : ''}: {arg.type}
                    </code>
                    {arg.about ? (
                      <>
                        {' '}
                        <Words text={arg.about} />
                      </>
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : null}
          </section>
        );
      })}
    </div>
  );
}

/* ---------------------------------------------------------- the hooks */

/** Every hook of an entry, a line each and what it gives. */
export function HookReference({ entry }: { entry: string }) {
  const info = HOOK_ENTRIES.find(e => e.name === entry);
  if (!info) throw new Error(`no hook entry is named ${entry}`);
  const hooks = readFunctions(info.types);
  const inside = readUnexported(info.types);
  return (
    <>
      <div className='reference-list'>
        {hooks.map(hook => (
          <section
            key={hook.name}
            id={refId('hook', hook.name)}
            className='reference-item'
          >
            <h3>
              <code>{hook.name}</code>
            </h3>
            <p className='reference-meta'>
              <code>
                {hook.name}({hook.params}): {hook.returns}
              </code>
            </p>
            <p>
              <Words text={hook.about} />
            </p>
            {hook.fields.length ? (
              <ul className='reference-fields'>
                {hook.fields.map(f => (
                  <li key={f.name}>
                    <code>{f.name}</code>
                    {f.about ? (
                      <>
                        {' '}
                        <Words text={f.about} />
                      </>
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : null}
          </section>
        ))}
      </div>
      {inside.length ? (
        <p id={refId('hooks-inside', entry)}>
          Also in the entry, for the packages' own use and left out of its
          types:{' '}
          {inside.map((name, i) => (
            <span key={name} id={refId('hook', name)}>
              {i > 0 ? ', ' : null}
              <code>{name}</code>
            </span>
          ))}
          . A host does not need them.
        </p>
      ) : null}
    </>
  );
}

/* --------------------------------------------------------- the shapes */

/** Every built-in shape, drawn by the engine at its default size, with its
 *  name, its category, its size and its named ports. */
export function ShapeReference() {
  const registry = withCorners(shapeRegistry(), DEFAULT_CORNERS);
  const style = {
    fill: 'var(--drawsmith-slate-soft)',
    stroke: 'var(--drawsmith-slate)',
  };
  return (
    <ul className='shape-grid'>
      {BUILTIN_SHAPES.map(name => {
        const definition = registry.get(name);
        const preview = shapePreview(definition, style);
        const ports = shapePorts(definition, { id: 'n', shape: name });
        const drawn = preview.elements.map(svgElementToString).join('');
        return (
          <li key={name} id={refId('shape', name)} className='shape-card'>
            <svg
              viewBox={preview.viewBox}
              aria-hidden='true'
              className='shape-picture'
              // biome-ignore lint/security/noDangerouslySetInnerHtml: the engine's own records for a built-in shape, written when the site is built
              dangerouslySetInnerHTML={{ __html: drawn }}
            />
            <code>{name}</code>
            <span>
              {definition.category ?? 'general'} · {preview.w} by {preview.h}
            </span>
            <span>
              {ports.length
                ? `Ports: ${ports.map(p => p.name).join(', ')}`
                : 'The four sides'}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

/* ---------------------------------------------------- theme variables */

/** What each palette variable's form is, from the comment on the
 *  function that makes it. */
function paletteForms(): { suffix: string; about: string }[] {
  const file = 'packages/core/src/theme/theme.ts';
  return [
    {
      suffix: '',
      about:
        readInterface('packages/core/dist/svg/index.d.ts', 'ThemeColors').find(
          f => f.name === 'palette'
        )?.about ?? '',
    },
    { suffix: '-soft', about: commentAbove(file, 'export function softTint') },
    {
      suffix: '-faint',
      about: commentAbove(file, 'export function faintTint'),
    },
    { suffix: '-ink', about: commentAbove(file, 'export function inkTint') },
    { suffix: '-on', about: commentAbove(file, 'export function onTint') },
  ];
}

/** A colour and its swatch. */
function Swatch({ value }: { value: string }) {
  return (
    <span className='swatch-value'>
      <span
        className='swatch'
        style={{ background: value }}
        aria-hidden='true'
      />
      <code>{value}</code>
    </span>
  );
}

/** Every CSS variable `theme.css` sets, with its value in light and dark
 *  and what it colours. */
export function VariableReference() {
  const colors = readInterface(
    'packages/core/dist/svg/index.d.ts',
    'ThemeColors'
  );
  const light = new Map(themeVariables(DEFAULT_THEME, 'light'));
  const dark = new Map(themeVariables(DEFAULT_THEME, 'dark'));
  const base = colors.flatMap(field => {
    const name = /`(--drawsmith-[a-z-]+)`/.exec(field.about)?.[1];
    if (!name || name.includes('<')) return [];
    const key = field.name as 'background';
    return [
      {
        name,
        about: field.about,
        light: light.get(name) ?? DEFAULT_THEME.light[key] ?? '',
        dark: dark.get(name) ?? DEFAULT_THEME.dark[key] ?? '',
      },
    ];
  });
  const forms = paletteForms();
  const keys = Object.keys(DEFAULT_THEME.light.palette);
  return (
    <>
      <section>
        <h2 id='colours'>The colours</h2>
        <div className='table-wrap'>
          <table className='reference-table'>
            <thead>
              <tr>
                <th scope='col'>Variable</th>
                <th scope='col'>Light</th>
                <th scope='col'>Dark</th>
                <th scope='col'>What it colours</th>
              </tr>
            </thead>
            <tbody>
              {base.map(v => (
                <tr
                  key={v.name}
                  id={refId('variable', v.name)}
                  data-variable={v.name}
                >
                  <td>
                    <code>{v.name}</code>
                  </td>
                  <td>
                    {v.light ? <Swatch value={v.light} /> : 'the background'}
                  </td>
                  <td>
                    {v.dark ? <Swatch value={v.dark} /> : 'the background'}
                  </td>
                  <td>
                    <Words text={v.about} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <section>
        <h2 id='palette'>The palette</h2>
        <p>
          Each of the {keys.length} colours a document names by key comes in
          five forms:
        </p>
        <ul>
          {forms.map(form => (
            <li key={form.suffix}>
              <code>--drawsmith-&lt;key&gt;{form.suffix}</code>:{' '}
              <Words text={form.about} />
            </li>
          ))}
        </ul>
        <div className='table-wrap'>
          <table className='reference-table'>
            <thead>
              <tr>
                <th scope='col'>Variable</th>
                <th scope='col'>Light</th>
                <th scope='col'>Dark</th>
              </tr>
            </thead>
            <tbody>
              {keys.flatMap(key =>
                forms.map(form => {
                  const name = `--drawsmith-${key}${form.suffix}`;
                  return (
                    <tr
                      key={name}
                      id={refId('variable', name)}
                      data-variable={name}
                    >
                      <td>
                        <code>{name}</code>
                      </td>
                      <td>
                        <Swatch value={light.get(name) ?? ''} />
                      </td>
                      <td>
                        <Swatch value={dark.get(name) ?? ''} />
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
      <section>
        <h2 id='shadows'>The shadows</h2>
        <p>
          One variable for each shadow the theme defines: the colour the shadow
          is cast in, with its strength as the colour's alpha. Where a shadow
          falls and how blurred it is are numbers of the theme.
        </p>
        <div className='table-wrap'>
          <table className='reference-table'>
            <thead>
              <tr>
                <th scope='col'>Variable</th>
                <th scope='col'>Light</th>
                <th scope='col'>Dark</th>
                <th scope='col'>Where it falls</th>
              </tr>
            </thead>
            <tbody>
              {shadowLooks(DEFAULT_THEME).map(([key, look]) => {
                const name = `--drawsmith-shadow-${key}`;
                return (
                  <tr
                    key={name}
                    id={refId('variable', name)}
                    data-variable={name}
                  >
                    <td>
                      <code>{name}</code>
                    </td>
                    <td>
                      <Swatch value={look.light} />
                    </td>
                    <td>
                      <Swatch value={look.dark} />
                    </td>
                    <td>
                      {look.x} across and {look.y} down, blurred by {look.blur}.
                      Named <code>{key}</code> in <code>style.shadow</code>.
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
      <section>
        <h2 id='fonts'>The fonts</h2>
        <div className='table-wrap'>
          <table className='reference-table'>
            <thead>
              <tr>
                <th scope='col'>Variable</th>
                <th scope='col'>The stack</th>
                <th scope='col'>What it sets</th>
              </tr>
            </thead>
            <tbody>
              {Object.entries(DEFAULT_THEME.fonts).map(([key, stack]) => {
                const name =
                  key === 'sans'
                    ? '--drawsmith-font'
                    : `--drawsmith-font-${key}`;
                return (
                  <tr
                    key={name}
                    id={refId('variable', name)}
                    data-variable={name}
                  >
                    <td>
                      <code>{name}</code>
                    </td>
                    <td>
                      <code>{stack}</code>
                    </td>
                    <td>
                      {key === 'sans' ? (
                        'Every label that names no font, and the fallback after a family a document names.'
                      ) : (
                        <>
                          Labels whose style names the font <code>{key}</code>.
                        </>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}

/* ----------------------------------------------------------- warnings */

/** Every stable code a reader, a writer, layout, a repair or a check can
 *  give, by who gives it, with what it means. */
export function WarningReference() {
  return (
    <>
      {CODE_LISTS.map(list => (
        <section key={list.id}>
          <h2 id={refId('codes', list.id)}>{list.title}</h2>
          <p>
            <Words text={list.from} />
          </p>
          <div className='table-wrap'>
            <table className='reference-table'>
              <thead>
                <tr>
                  <th scope='col'>Code</th>
                  <th scope='col'>What it means</th>
                </tr>
              </thead>
              <tbody>
                {readCodes(list).map(entry => (
                  <tr
                    key={entry.code}
                    id={refId('code', list.id, entry.code)}
                    data-code={`${list.id}:${entry.code}`}
                  >
                    <td>
                      <code>{entry.code}</code>
                    </td>
                    <td>
                      <Words text={entry.about} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ))}
    </>
  );
}

/* ------------------------------------------------------ a type's props */

/** Every prop of a component, or field of a handle or an options object,
 *  with its type and what it does, from the declarations. */
export function PropsReference({
  types,
  name,
  id,
}: {
  /** The declaration file, from the repository's root. */
  types: string;
  /** The interface or type it declares. */
  name: string;
  /** The id the table's rows take, `prop-<id>-<field>`. */
  id: string;
}) {
  const fields = readInterface(types, name).filter(
    f => !f.name.startsWith('__')
  );
  return (
    <div className='table-wrap' id={refId('props', id)}>
      <table className='reference-table'>
        <thead>
          <tr>
            <th scope='col'>Prop</th>
            <th scope='col'>Type</th>
            <th scope='col'>What it does</th>
          </tr>
        </thead>
        <tbody>
          {fields.map(f => (
            <tr key={f.name} id={refId('prop', id, f.name)}>
              <td>
                <code>
                  {f.name}
                  {f.optional ? '?' : ''}
                </code>
              </td>
              <td>
                <code>
                  {f.type.length > 80 ? `${f.type.slice(0, 77)}...` : f.type}
                </code>
              </td>
              <td>
                <Words text={f.about} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/* -------------------------------------------- the editor's slots */

/** The ready-made editor's slots and states, read from the table the
 *  registry keeps beside its parts, which its own tests hold to the code. */
export function RegistrySlots() {
  const text = readFileSync(join(ROOT, 'registry/README.md'), 'utf8');
  const start = text.indexOf('| Part | `data-slot`');
  const lines = text.slice(start).split('\n');
  const rows = lines
    .slice(
      2,
      lines.findIndex(l => !l.startsWith('|'))
    )
    .map(line =>
      line
        .slice(1, -1)
        .split(/(?<!\\)\|/)
        .map(cell => cell.trim().replace(/\\\|/g, '|'))
    );
  return (
    <div className='table-wrap' id='slots'>
      <table className='reference-table'>
        <thead>
          <tr>
            <th scope='col'>Part</th>
            <th scope='col'>
              <code>data-slot</code>
            </th>
            <th scope='col'>States</th>
            <th scope='col'>Says which</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(cells => (
            <tr key={cells.join(' ')} data-slot-row={cells[1]}>
              {['part', 'slot', 'states', 'which'].map((column, i) => (
                <td key={column}>
                  <Words text={cells[i] ?? ''} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/* ------------------------------------------------------- the icons */

/** Every built-in icon, drawn from its own paths, with its name, the
 *  library it comes from and the name it has there. */
export function IconReference() {
  return (
    <ul className='shape-grid icon-grid'>
      {BUILTIN_ICONS.map(icon => (
        <li
          key={icon.name}
          id={refId('icon', icon.name)}
          className='shape-card'
        >
          <svg
            viewBox={icon.viewBox.join(' ')}
            aria-hidden='true'
            className='icon-picture'
          >
            {/* An icon may draw the same path twice (filled, then
                stroked over), so a path is known by its place. */}
            {icon.paths.map((path, at) =>
              path.paint === 'fill' ? (
                <path
                  // biome-ignore lint/suspicious/noArrayIndexKey: the list is fixed data, never reordered
                  key={at}
                  d={path.d}
                  fill={path.color ?? 'currentColor'}
                  fillRule={path.fillRule}
                />
              ) : (
                <path
                  // biome-ignore lint/suspicious/noArrayIndexKey: the list is fixed data, never reordered
                  key={at}
                  d={path.d}
                  fill='none'
                  stroke={path.color ?? 'currentColor'}
                  strokeWidth={path.strokeWidth}
                  strokeLinecap='round'
                  strokeLinejoin='round'
                />
              )
            )}
          </svg>
          <code>{icon.name}</code>
          <span>
            {icon.library}: {icon.original}
          </span>
        </li>
      ))}
    </ul>
  );
}

/* ------------------------------------------ a table a README keeps */

/** The first table after the line holding `after` in a package's README,
 *  so a page shows the table the package documents itself with. */
export function ReadmeTable({ file, after }: { file: string; after: string }) {
  const text = readFileSync(join(ROOT, file), 'utf8');
  const from = text.indexOf(after);
  if (from < 0) throw new Error(`${file} has no line holding ${after}`);
  const lines = text.slice(from).split('\n');
  const head = lines.findIndex(l => l.startsWith('|'));
  const end = lines.findIndex((l, i) => i > head && !l.startsWith('|'));
  const split = (line: string) =>
    line
      .slice(1, -1)
      .split(/(?<!\\)\|/)
      .map(cell => cell.trim().replace(/\\\|/g, '|'));
  const columns = split(lines[head] ?? '');
  const rows = lines.slice(head + 2, end).map(split);
  return (
    <div className='table-wrap'>
      <table className='reference-table'>
        <thead>
          <tr>
            {columns.map(c => (
              <th key={c} scope='col'>
                <Words text={c} />
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(cells => (
            <tr key={cells.join(' ')}>
              {columns.map((c, i) => (
                <td key={c}>
                  <Words text={cells[i] ?? ''} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
