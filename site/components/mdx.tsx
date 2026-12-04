import Link from 'next/link';
import type { ComponentProps, ReactNode } from 'react';
import { NoteIcon } from '@/components/icons/note';
import { readPackages } from '~/lib/packages';
import type { DocsPage } from '~/lib/source';
import {
  ApiEntries,
  ApiIndex,
  ApiInternal,
  Part,
  Signature,
  TypeText,
} from './api';
import {
  CodeBlock,
  CodeBlockTab,
  CodeBlockTabs,
  CodeBlockTabsList,
  CodeBlockTabsTrigger,
  type CodeNameLink,
} from './code-block';
import { Example, Files, RenderedInScript } from './example';
import { Lines } from './lines';
import {
  CommandReference,
  FormatReference,
  HookReference,
  IconReference,
  PropsReference,
  ReadmeTable,
  RegistrySlots,
  ShapeReference,
  VariableReference,
  WarningReference,
} from './reference';
import { ReferenceHome, ReferenceHub, ReferencePage } from './reference-area';
import { KeyTable } from './reference-live';
import { Roadmap } from './roadmap';
import { Source } from './source';

/** An id for a heading made from words or a package name. */
export function slugOf(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

/** A note to the reader: an ink frame, never the hand's colour. */
export function Note({ children }: { children: ReactNode }) {
  return (
    <div className='callout' role='note'>
      <NoteIcon />
      <div>{children}</div>
    </div>
  );
}

/** Every published package, its entries and their size budgets, read from
 *  the packages themselves when the site is built. */
export function PackageTable() {
  return (
    <>
      {readPackages().map(pkg => (
        <section key={pkg.name}>
          <h2 id={slugOf(pkg.name)}>
            <code>{pkg.name}</code>
          </h2>
          <p>{pkg.description}</p>
          <div className='table-wrap'>
            <table>
              <thead>
                <tr>
                  <th scope='col'>Entry</th>
                  <th scope='col'>What it holds</th>
                  <th scope='col'>Budget, gzipped</th>
                </tr>
              </thead>
              <tbody>
                {pkg.entries.map(entry => (
                  <tr key={entry.name}>
                    <td>
                      <code>{entry.name}</code>
                    </td>
                    <td>
                      {entry.internal
                        ? 'Loaded by other entries when needed, not for hosts'
                        : (entry.holds ?? '')}
                    </td>
                    <td>
                      {entry.budgetKb !== undefined
                        ? `${entry.budgetKb} kB`
                        : 'not held to one'}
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

/** The entries named, with what each holds and its size budget, for a
 *  package's overview. */
export function EntryTable({ entries }: { entries: string[] }) {
  const all = readPackages().flatMap(pkg => pkg.entries);
  const rows = entries.flatMap(name => all.filter(e => e.name === name));
  return (
    <div className='table-wrap'>
      <table>
        <thead>
          <tr>
            <th scope='col'>Entry</th>
            <th scope='col'>What it holds</th>
            <th scope='col'>Budget, gzipped</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(entry => (
            <tr key={entry.name}>
              <td>
                <code>{entry.name}</code>
              </td>
              <td>{entry.holds ?? ''}</td>
              <td>
                {entry.budgetKb !== undefined
                  ? `${entry.budgetKb} kB`
                  : 'not held to one'}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Links inside the site go through Next's router; others open as they
 *  are. */
function Anchor({ href = '', ...props }: ComponentProps<'a'>) {
  if (href.startsWith('/') || href.startsWith('#'))
    return <Link href={href} {...props} />;
  return <a href={href} {...props} />;
}

/** A table that scrolls on its own on a narrow window. */
function Table(props: ComponentProps<'table'>) {
  return (
    <div className='table-wrap'>
      <table {...props} />
    </div>
  );
}

/** Shiki's block, framed, with the names it links listed under it. */
function Pre({
  title,
  'data-names': names,
  ...props
}: ComponentProps<'pre'> & {
  'data-language'?: string;
  'data-names'?: string;
}) {
  return (
    <CodeBlock
      {...props}
      title={title}
      language={props['data-language']}
      names={names ? (JSON.parse(names) as CodeNameLink[]) : undefined}
    />
  );
}

/** What a page's MDX body takes as its components. */
type PageComponents = NonNullable<
  ComponentProps<DocsPage['data']['body']>['components']
>;

/** The components MDX pages are drawn with. */
export function mdxComponents(): PageComponents {
  return {
    a: Anchor,
    pre: Pre,
    table: Table,
    CodeBlockTabs,
    CodeBlockTabsList,
    CodeBlockTabsTrigger,
    CodeBlockTab,
    Note,
    Example,
    Files,
    RenderedInScript,
    Signature,
    ApiEntries,
    ApiIndex,
    ApiInternal,
    Part,
    TypeText,
    Source,
    Lines,
    PackageTable,
    Roadmap,
    EntryTable,
    FormatReference,
    CommandReference,
    HookReference,
    IconReference,
    PropsReference,
    ReadmeTable,
    RegistrySlots,
    ReferenceHome,
    ReferenceHub,
    ReferencePage,
    ShapeReference,
    KeyTable,
    VariableReference,
    WarningReference,
  };
}
