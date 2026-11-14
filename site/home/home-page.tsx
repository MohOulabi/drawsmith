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
import { AREA_NAMES, ROADMAP, type RoadmapArea } from '~/lib/roadmap';
import { buildHome, type SnippetName } from './built';
import { Words } from './code';
import { COPY, type Copy, type Lang } from './copy';
import { LINKS, WEIGHT_KB } from './facts';
import { frameWords } from './frame-words';
import { type CodeLines, tokenCss } from './highlight';
import { Files, Kinds, Ladder, RightToLeft, Section, Themes } from './sections';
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

/** What is planned and being built, by the part of Drawsmith it is
 *  about, from the roadmap. */
function Coming({ lang, t }: { lang: Lang; t: Copy }) {
  const groups = new Map<RoadmapArea, string[]>();
  for (const item of ROADMAP) {
    if (item.status !== 'planned' && item.status !== 'next') continue;
    const title = lang === 'en' ? item.title : t.coming.items[item.id];
    if (!title)
      throw new Error(`the home page has no ${lang} title for ${item.id}`);
    groups.set(item.area, [...(groups.get(item.area) ?? []), title]);
  }
  return (
    <Section id='coming' title={t.coming.title} body={t.coming.body}>
      <div className='planned'>
        {[...groups].map(([area, titles]) => (
          <section key={area} className='planned-group'>
            <h3>{lang === 'en' ? AREA_NAMES[area] : t.coming.areas[area]}</h3>
            <ul>
              {titles.map(title => (
                <li key={title}>{title}</li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      <p className='planned-more'>
        <Link className='act' href={LINKS.roadmap}>
          {t.coming.roadmap}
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
          <Link href={LINKS.compatibility}>{t.links.compatibility}</Link>
          <a href={LINKS.licence}>{t.links.licence}</a>
          <a href={LINKS.changes}>{t.links.changes}</a>
        </p>
      </div>
    </Section>
  );
}

/**
 * The home page in one language: what Drawsmith is and how to get it, a
 * model's reply drawn as it arrives and then edited, the three ways to use
 * it, themes, the kinds of diagram, a small workflow, Arabic, export, what
 * is planned, and the facts. Every word and a still picture of every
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
      <Masthead
        words={words}
        home={lang === 'ar' ? '/ar' : '/'}
        language={
          lang === 'ar'
            ? { href: '/', label: 'English', lang: 'en' }
            : { href: '/ar', label: 'العربية', lang: 'ar' }
        }
      />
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
        <Kinds lang={lang} kinds={built.kinds} />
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
        <Coming lang={lang} t={t} />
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
