import './home.css';
import Link from 'next/link';
import type * as React from 'react';
import {
  CodeBlockTab,
  CodeBlockTabs,
  CodeBlockTabsList,
  CodeBlockTabsTrigger,
} from '~/components/code-block';
import { BetaNote, Masthead } from '~/components/docs-frame';
import { GitHubMark, Mark } from '~/components/logo';
import { highlightCode } from '~/lib/highlight';
import { buildHome, type SnippetName } from './built';
import { Words } from './code';
import { COPY, type Copy, type Lang } from './copy';
import { LINKS, WEIGHT_KB } from './facts';
import { frameWords } from './frame-words';
import { type CodeLines, tokenCss } from './highlight';
import {
  Bring,
  Files,
  Kinds,
  Ladder,
  RightToLeft,
  Section,
  Themes,
} from './sections';
import { Stage } from './stage';
import { Workflow } from './workflow';

/** The package managers the install line offers, and their commands. */
const INSTALL = [
  { id: 'npm', command: 'npm install @drawsmith/react' },
  { id: 'pnpm', command: 'pnpm add @drawsmith/react' },
  { id: 'bun', command: 'bun add @drawsmith/react' },
] as const;

/** The install line, in the docs' own tabs: one package manager chosen
 *  here is chosen on every page. */
async function Install({ label }: { label: string }) {
  const blocks = await Promise.all(
    INSTALL.map(i => highlightCode(i.command, 'sh'))
  );
  return (
    <div className='install' dir='ltr'>
      <CodeBlockTabs defaultValue='npm' groupId='package-manager'>
        <CodeBlockTabsList label={label}>
          {INSTALL.map(i => (
            <CodeBlockTabsTrigger key={i.id} value={i.id}>
              {i.id}
            </CodeBlockTabsTrigger>
          ))}
        </CodeBlockTabsList>
        {INSTALL.map((i, n) => (
          <CodeBlockTab key={i.id} value={i.id}>
            {blocks[n]}
          </CodeBlockTab>
        ))}
      </CodeBlockTabs>
    </div>
  );
}

/** Only the snippets a section shows, so the page carries each once. */
function pick<K extends SnippetName>(
  all: Record<SnippetName, CodeLines>,
  names: K[]
): Record<K, CodeLines> {
  return Object.fromEntries(names.map(n => [n, all[n]])) as Record<
    K,
    CodeLines
  >;
}

/** What makes it fit a model's writing: six short facts, in words. */
function Proof({ t }: { t: Copy }) {
  return (
    <Section id='proof' title={t.proof.title} body={t.proof.body}>
      <ul className='points'>
        {t.proof.points.map((point, n) => (
          <li key={point.name} className='point'>
            <span className='point-n' aria-hidden='true'>
              {String(n + 1).padStart(2, '0')}
            </span>
            <h3>{point.name}</h3>
            <p>{point.about}</p>
          </li>
        ))}
      </ul>
    </Section>
  );
}

/** The whole apps of the examples, each a picture that leads to its
 *  page. The pictures are the gallery's own, in the page's mode, with
 *  their size given so nothing moves when they load. */
function Apps({ t }: { t: Copy }) {
  return (
    <Section id='apps' title={t.apps.title} body={t.apps.body} tone='woad'>
      <ul className='apps'>
        {(['wall', 'atlas', 'spindle'] as const).map(name => (
          <li key={name}>
            <Link className='app' href={`/examples/${name}`}>
              <span className='app-shot'>
                {(['light', 'dark'] as const).map(mode => (
                  // biome-ignore lint/performance/noImgElement: a static export serves pictures as files, with no image service
                  <img
                    key={mode}
                    className={`app-shot-${mode}`}
                    src={`/gallery/${name}-${mode}.webp`}
                    alt=''
                    width={1440}
                    height={900}
                    loading='lazy'
                    decoding='async'
                  />
                ))}
              </span>
              <span className='app-name'>{t.apps.items[name].name}</span>
              <span className='app-about'>{t.apps.items[name].about}</span>
            </Link>
          </li>
        ))}
      </ul>
      <p className='apps-more'>
        <Link className='act' href={LINKS.examples}>
          {t.apps.all}
        </Link>
      </p>
    </Section>
  );
}

/** The facts as a title block, and the way in. */
function Facts({ t, install }: { t: Copy; install: React.ReactNode }) {
  return (
    <Section id='facts' title={t.facts.title} body={t.facts.body}>
      <div className='sheet'>
        <div className='sheet-name'>
          <Mark size={28} />
          <div>
            <p className='wordmark'>Drawsmith</p>
            <p className='sheet-sub'>{t.facts.sheetName}</p>
          </div>
        </div>
        <dl className='sheet-rows'>
          {t.facts.rows.map(r => (
            <div key={r.term} className='sheet-row'>
              <dt>{r.term}</dt>
              <dd>{r.value}</dd>
            </div>
          ))}
          <div className='sheet-row'>
            <dt>{t.facts.licence}</dt>
            <dd>
              <a href={LINKS.licence}>MIT</a>
            </dd>
          </div>
          <div className='sheet-row' data-status=''>
            <dt>{t.facts.status}</dt>
            <dd>{t.beta}</dd>
          </div>
          <div className='sheet-row sheet-weight'>
            <dt>{t.facts.sheetTitle}</dt>
            <dd>
              <span className='weights' dir='ltr'>
                <span>
                  <b>{t.kb(WEIGHT_KB.viewer)}</b> @drawsmith/react
                </span>
                <span>
                  <b>{t.kb(WEIGHT_KB.engine)}</b> @drawsmith/core
                </span>
              </span>
              <span className='weight-note'>{t.facts.weightNote}</span>
            </dd>
          </div>
        </dl>
      </div>
      <div className='end'>
        <p className='end-title'>{t.facts.end}</p>
        {install}
        <div className='actions'>
          <Link className='act primary' href={LINKS.editor}>
            {t.hero.openEditor}
          </Link>
          <Link className='act' href={LINKS.docs}>
            {t.hero.readDocs}
          </Link>
          <Link className='act' href={LINKS.examples}>
            {t.facts.examples}
          </Link>
          <a className='act' href={LINKS.source}>
            <GitHubMark />
            {t.nav.source}
          </a>
        </div>
        <p className='repo-links'>
          <a href={LINKS.licence}>{t.links.licence}</a>
          <a href={LINKS.changes}>{t.links.changes}</a>
        </p>
      </div>
    </Section>
  );
}

/**
 * The home page in one language: what Drawsmith is and how to get it, a
 * model's reply drawn as it arrives and then edited, what makes it fit a
 * model's writing, the three ways to use it, themes, whole apps built on
 * it, the kinds of diagram, the formats it reads, a small workflow,
 * Arabic, export, and the facts. Every word and a still picture of every
 * diagram are in the HTML; the live parts take over in the browser.
 */
export async function HomePage({ lang }: { lang: Lang }) {
  const t = COPY[lang];
  const built = await buildHome(lang);
  const words = frameWords(t);
  const install = <Install label={t.hero.install} />;
  return (
    <div className='landing'>
      {/* The colours of coloured code, by run (see highlight.ts). */}
      <style>{tokenCss('.landing')}</style>
      <Masthead words={words} home='/' />
      <BetaNote words={words} />
      <main id='main'>
        <section className='hero' aria-labelledby='hero-title'>
          <div className='wrap'>
            <div className='hero-top'>
              <h1 id='hero-title' className='display'>
                {t.hero.title}
              </h1>
              <div className='hero-row'>
                <div>
                  <p className='lead'>{t.hero.lead}</p>
                  <div className='actions'>
                    <Link className='act primary' href={LINKS.editor}>
                      {t.hero.openEditor}
                    </Link>
                    <Link className='act' href={LINKS.docs}>
                      {t.hero.readDocs}
                    </Link>
                  </div>
                </div>
                {install}
              </div>
            </div>
            <Stage
              lang={lang}
              known={{ wide: built.reply.wide, narrow: built.reply.narrow }}
              still={built.reply.still}
            />
          </div>
        </section>
        <Proof t={t} />
        <Ladder
          lang={lang}
          built={{
            render: built.render,
            view: built.view,
            edit: built.edit,
            snippets: pick(built.snippets, ['render', 'view', 'edit']),
          }}
        />
        <Themes
          lang={lang}
          still={built.themes.still}
          snippets={pick(built.snippets, [
            'lineweight',
            'dark',
            'blueprint',
            'classic',
          ])}
        />
        <Apps t={t} />
        <Kinds lang={lang} kinds={built.kinds} />
        <Bring lang={lang} bring={built.bring} />
        <Workflow
          lang={lang}
          still={built.flow.still}
          code={built.snippets.workflow}
        />
        <RightToLeft lang={lang} delivery={built.rtl} />
        <Files
          lang={lang}
          still={built.files.still}
          snippets={pick(built.snippets, ['cli', 'picture'])}
        />
        <Facts t={t} install={install} />
      </main>
      <footer className='foot'>
        <div className='wrap foot-in'>
          <p>
            <Words text={t.footer} />
          </p>
        </div>
      </footer>
    </div>
  );
}
