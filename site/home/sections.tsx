'use client';

// The home page's sections below the first screen. Each is drawn whole
// when the site is built, its diagrams as still pictures; the viewer, the
// editor and the export code load only when a section nears the view, and
// then take the pictures' places.

import type { Scene } from '@drawsmith/core/svg';
import type { DiagramHandle } from '@drawsmith/react';
import Link from 'next/link';
import * as React from 'react';
import { ExportIcon } from '@/components/icons/export';
import { FitIcon } from '@/components/icons/fit';
import { MinusIcon } from '@/components/icons/minus';
import { PlusIcon } from '@/components/icons/plus';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import type { BringBuilt, CodePair, HomeBuilt, ShownBuilt } from './built';
import { Code, Words } from './code';
import { COPY, type Lang } from './copy';
import { LINKS, WEIGHT_KB } from './facts';
import type { CodeLines } from './highlight';
import { paint } from './paint';
import { useHeroDoc, useModule, useNarrow, useNear } from './shared';
import {
  BRING_FORMATS,
  type BringFormat,
  correctedMermaid,
  DELIVERY_COLOURS,
  KINDS,
  type Kind,
  REPLY,
  REPLY_COLOURS,
} from './sources';

const loadViewer = () => import('./live/viewer');
const LadderEditor = React.lazy(() => import('./live/ladder-editor'));
const ThemedDiagram = React.lazy(() => import('./live/themed-diagram'));

/** The theme choices, in the order they are offered. */
const THEME_IDS = ['lineweight', 'dark', 'blueprint', 'classic'] as const;
type ThemeId = (typeof THEME_IDS)[number];

/** A picture drawn when the site was built, in place of a live drawing. */
export function Still({
  svg,
  className,
}: {
  svg: string;
  className?: string;
}): React.JSX.Element {
  return (
    <div
      className={`still-art${className ? ` ${className}` : ''}`}
      // An SVG string renderDiagram wrote when the site was built.
      // biome-ignore lint/security/noDangerouslySetInnerHtml: see above
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
}

/** A section of the page: a heading, a few sentences, then its content. */
export function Section({
  id,
  title,
  body,
  tone,
  aside,
  children,
}: {
  id: string;
  title: string;
  body: string;
  tone?: string;
  /** Set beside the heading, with the content in a column of its own:
   *  for a section whose content is one drawing. */
  aside?: React.ReactNode;
  children: React.ReactNode;
}): React.JSX.Element {
  const head = (
    <>
      <h2 id={`${id}-title`} className='title'>
        {title}
      </h2>
      <p className='body'>
        <Words text={body} />
      </p>
    </>
  );
  return (
    <section
      className='sec'
      id={id}
      aria-labelledby={`${id}-title`}
      data-tone={tone}
    >
      <div className='wrap'>
        {aside ? (
          <div className='sec-side'>
            <div className='sec-say'>
              {head}
              {aside}
            </div>
            <div className='sec-show'>{children}</div>
          </div>
        ) : (
          <>
            <div className='sec-head'>{head}</div>
            {children}
          </>
        )}
      </div>
    </section>
  );
}

/** The first `most` lines of coloured code, and how many more it has. */
function opening(
  lines: CodeLines,
  most: number
): { lines: CodeLines; more: number } {
  if (lines.length <= most + 2) return { lines, more: 0 };
  return { lines: lines.slice(0, most), more: lines.length - most };
}

/**
 * A diagram's source in its forms, as tabs: Drawsmith's own document first
 * and chosen, then Mermaid where the diagram has a Mermaid form. Changing
 * the tab changes the text, never the drawing. Both are in the page from
 * the start, and with scripts off both show.
 */
export function FormatTabs({
  lang,
  json,
  mermaid,
  most = 22,
  className,
}: {
  lang: Lang;
  json: CodePair;
  mermaid?: CodeLines | undefined;
  most?: number;
  className?: string;
}): React.JSX.Element {
  const t = COPY[lang];
  const narrow = useNarrow();
  const shown = opening(narrow ? json.narrow : json.wide, most);
  return (
    <Tabs
      defaultValue='drawsmith'
      className={`formats${className ? ` ${className}` : ''}`}
      dir={lang === 'ar' ? 'rtl' : 'ltr'}
      data-formats=''
    >
      <TabsList aria-label={t.formats.label} className='formats-tabs'>
        <TabsTrigger value='drawsmith' data-format='drawsmith'>
          {t.formats.drawsmith}
        </TabsTrigger>
        {mermaid ? (
          <TabsTrigger value='second' data-format='second'>
            {t.formats.mermaid}
          </TabsTrigger>
        ) : null}
      </TabsList>
      <TabsContent
        value='drawsmith'
        className='formats-pane formats-doc'
        forceMount
      >
        <Code lines={shown.lines} />
        {shown.more > 0 ? (
          <p className='formats-more'>{t.formats.more(shown.more)}</p>
        ) : null}
      </TabsContent>
      {mermaid ? (
        <TabsContent value='second' className='formats-pane' forceMount>
          <Code lines={mermaid} />
        </TabsContent>
      ) : null}
    </Tabs>
  );
}

/* ------------------------------------------------------------- ladder */

function Step({
  title,
  body,
  code,
  meta,
  children,
  extra,
}: {
  title: string;
  body: string;
  code: CodeLines;
  meta: string;
  children: React.ReactNode;
  extra?: React.ReactNode;
}): React.JSX.Element {
  return (
    <div className='step'>
      <div className='step-say'>
        <h3>{title}</h3>
        <p>
          <Words text={body} />
        </p>
        <Code lines={code} />
        <p className='meta' dir='auto'>
          {meta}
        </p>
        {extra}
      </div>
      <div className='step-show'>{children}</div>
    </div>
  );
}

function ViewStep({
  lang,
  still,
  near,
}: {
  lang: Lang;
  still: string;
  near: boolean;
}): React.JSX.Element {
  const t = COPY[lang];
  const viewer = useModule(loadViewer, near);
  const handle = React.useRef<DiagramHandle>(null);
  const Diagram = viewer?.Diagram;
  return (
    <div className='viewer'>
      {Diagram ? (
        <Diagram
          ref={handle}
          className='viewer-diagram'
          source={correctedMermaid(REPLY[lang])}
          theme={viewer.LINEWEIGHT_THEME}
          transformScene={paint(REPLY_COLOURS)}
          streaming={false}
          title={t.stage.canvasTitle}
        />
      ) : (
        <Still svg={still} className='viewer-diagram' />
      )}
      <div className='viewer-tools' dir='ltr'>
        <Button
          variant='ghost'
          size='icon-sm'
          aria-label={t.ladder.view.zoomOut}
          disabled={!Diagram}
          onClick={() => handle.current?.zoomOut()}
        >
          <MinusIcon />
        </Button>
        <Button
          variant='ghost'
          size='icon-sm'
          aria-label={t.ladder.view.fit}
          disabled={!Diagram}
          onClick={() => handle.current?.fit()}
        >
          <FitIcon />
        </Button>
        <Button
          variant='ghost'
          size='icon-sm'
          aria-label={t.ladder.view.zoomIn}
          disabled={!Diagram}
          onClick={() => handle.current?.zoomIn()}
        >
          <PlusIcon />
        </Button>
      </div>
    </div>
  );
}

export function Ladder({
  lang,
  built,
}: {
  lang: Lang;
  built: Pick<HomeBuilt, 'render' | 'view' | 'edit'> & {
    snippets: Record<'render' | 'view' | 'edit', CodeLines>;
  };
}): React.JSX.Element {
  const t = COPY[lang];
  const ref = React.useRef<HTMLDivElement>(null);
  const near = useNear(ref, '200px');
  const [tab, setTab] = React.useState('render');
  const kb = (n: number) => `${t.kb(n)} ${t.ladder.size}`;
  const { render } = built;
  return (
    <Section id='use' title={t.ladder.title} body={t.ladder.intro}>
      <Tabs
        value={tab}
        onValueChange={setTab}
        className='ladder'
        dir={lang === 'ar' ? 'rtl' : 'ltr'}
        ref={ref}
      >
        <TabsList aria-label={t.ladder.tabs} className='ladder-tabs'>
          {(['render', 'view', 'edit'] as const).map((id, i) => (
            <TabsTrigger key={id} value={id} data-step={id}>
              <span className='step-no' aria-hidden='true'>
                {(i + 1).toLocaleString(lang === 'ar' ? 'ar-EG' : 'en')}
              </span>
              {t.ladder[id].tab}
            </TabsTrigger>
          ))}
        </TabsList>
        <TabsContent value='render' forceMount>
          <Step
            title={t.ladder.render.title}
            body={t.ladder.render.body}
            code={built.snippets.render}
            meta={`@drawsmith/core/render · ${kb(WEIGHT_KB.render)}`}
          >
            <FormatTabs
              lang={lang}
              json={render.json}
              mermaid={render.mermaid}
              most={10}
              className='render-input'
            />
            <figure className='render'>
              <Code
                lines={render.head}
                label={t.ladder.render.start}
                className='render-head'
              />
              <Still svg={render.svg} className='render-picture' />
              <figcaption>
                {t.ladder.render.caption(t.bytes(render.bytes))}
              </figcaption>
            </figure>
          </Step>
        </TabsContent>
        <TabsContent value='view' forceMount>
          <Step
            title={t.ladder.view.title}
            body={t.ladder.view.body}
            code={built.snippets.view}
            meta={`@drawsmith/react · ${kb(WEIGHT_KB.viewer)}`}
          >
            <ViewStep
              lang={lang}
              still={built.view.still}
              near={near || tab === 'view'}
            />
          </Step>
        </TabsContent>
        <TabsContent value='edit' forceMount>
          <Step
            title={t.ladder.edit.title}
            body={t.ladder.edit.body}
            code={built.snippets.edit}
            meta={`@drawsmith/react/edit · ${kb(WEIGHT_KB.edit)}`}
            extra={
              <p className='headless'>
                <Words text={t.ladder.edit.headless} />{' '}
                <Link href={LINKS.headless}>{t.ladder.edit.headlessLink}</Link>
              </p>
            }
          >
            <div className='editor-box'>
              {near || tab === 'edit' ? (
                <React.Suspense fallback={<Still svg={built.edit.still} />}>
                  <LadderEditor lang={lang} still={built.edit.still} />
                </React.Suspense>
              ) : (
                <Still svg={built.edit.still} />
              )}
            </div>
          </Step>
        </TabsContent>
      </Tabs>
    </Section>
  );
}

/* ------------------------------------------------------------- themes */

export function Themes({
  lang,
  still,
  snippets,
}: {
  lang: Lang;
  still: string;
  snippets: Record<ThemeId, CodeLines>;
}): React.JSX.Element {
  const t = COPY[lang];
  const ref = React.useRef<HTMLDivElement>(null);
  const near = useNear(ref);
  const [id, setId] = React.useState<ThemeId>('lineweight');
  return (
    <Section
      id='themes'
      title={t.themes.title}
      body={t.themes.body}
      tone='woad'
    >
      <div className='themes' ref={ref}>
        <div className='themes-show'>
          <ToggleGroup
            type='single'
            value={id}
            onValueChange={v => v && setId(v as ThemeId)}
            aria-label={t.themes.choose}
            className='theme-pick'
            dir={lang === 'ar' ? 'rtl' : 'ltr'}
          >
            {THEME_IDS.map(k => (
              <ToggleGroupItem key={k} value={k} data-theme-choice={k}>
                {t.themes.names[k]}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
          {near ? (
            <React.Suspense
              fallback={
                <div className='theme-stage' data-theme='light'>
                  <Still svg={still} className='theme-diagram' />
                </div>
              }
            >
              <ThemedDiagram lang={lang} id={id} />
            </React.Suspense>
          ) : (
            <div className='theme-stage' data-theme='light'>
              <Still svg={still} className='theme-diagram' />
            </div>
          )}
        </div>
        <div className='themes-say'>
          {THEME_IDS.map(k => (
            <div
              key={k}
              className='theme-say'
              data-shown={k === id ? '' : undefined}
              data-theme-say={k}
            >
              <p className='theme-note'>
                <Words text={t.themes.notes[k]} />
              </p>
              <Code
                lines={snippets[k]}
                label={t.themes.names[k]}
                scrolls
                className='themes-code'
              />
            </div>
          ))}
        </div>
      </div>
    </Section>
  );
}

/* -------------------------------------------------------------- kinds */

function Thumb({
  kind,
  words,
  still,
  chosen,
  onChoose,
}: {
  kind: Kind;
  words: { name: string; about: string };
  still: string;
  chosen: boolean;
  onChoose: () => void;
}): React.JSX.Element {
  return (
    <button
      type='button'
      className='kind'
      aria-pressed={chosen}
      onClick={onChoose}
      data-kind={kind.id}
    >
      <span className='kind-art' aria-hidden='true'>
        <Still svg={still} className='kind-diagram' />
      </span>
      <span className='kind-name'>{words.name}</span>
      <span className='kind-about'>{words.about}</span>
    </button>
  );
}

export function Kinds({
  lang,
  kinds,
}: {
  lang: Lang;
  kinds: Record<Kind['id'], ShownBuilt>;
}): React.JSX.Element {
  const t = COPY[lang];
  const ref = React.useRef<HTMLDivElement>(null);
  const near = useNear(ref);
  const viewer = useModule(loadViewer, near);
  const [id, setId] = React.useState<Kind['id']>('sequence');
  const kind = KINDS.find(k => k.id === id) ?? KINDS[0];
  if (!kind) throw new Error('no kinds');
  const words = t.kinds.names[kind.id];
  const shown = kinds[kind.id];
  const Diagram = viewer?.Diagram;
  return (
    <Section id='kinds' title={t.kinds.title} body={t.kinds.body}>
      <div className='kinds' ref={ref}>
        <fieldset className='kind-row'>
          <legend className='sr-only'>{t.kinds.choose}</legend>
          {KINDS.map(k => (
            <Thumb
              key={k.id}
              kind={k}
              words={t.kinds.names[k.id]}
              still={kinds[k.id].still}
              chosen={k.id === id}
              onChoose={() => setId(k.id)}
            />
          ))}
        </fieldset>
        <div className='kind-stage'>
          <div className='kind-big'>
            {Diagram ? (
              <Diagram
                key={`${kind.id}-${lang}`}
                doc={shown.doc}
                theme={viewer.LINEWEIGHT_THEME}
                {...(kind.colours
                  ? { transformScene: paint(kind.colours) }
                  : {})}
                title={words.name}
                className='kind-big-diagram'
              />
            ) : (
              <Still svg={shown.still} className='kind-big-diagram' />
            )}
          </div>
          <div className='kind-source'>
            <FormatTabs
              key={`${kind.id}-${lang}`}
              lang={lang}
              json={shown.json}
              mermaid={shown.mermaid}
            />
          </div>
        </div>
      </div>
    </Section>
  );
}

/* -------------------------------------------------------------- bring */

/**
 * One small flow in every format the engine reads, as tabs: each the
 * source as a person has it, and beside it what that format's reader
 * makes of it, drawn when the site was built. Every pane is in the page
 * from the start, so with scripts off all four show.
 */
export function Bring({
  lang,
  bring,
}: {
  lang: Lang;
  bring: Record<BringFormat, BringBuilt>;
}): React.JSX.Element {
  const t = COPY[lang];
  return (
    <Section id='bring' title={t.bring.title} body={t.bring.body}>
      <Tabs
        defaultValue='mermaid'
        className='formats bring'
        dir={lang === 'ar' ? 'rtl' : 'ltr'}
      >
        <TabsList aria-label={t.bring.choose} className='formats-tabs'>
          {BRING_FORMATS.map(f => (
            <TabsTrigger key={f} value={f} data-bring={f}>
              {t.bring.tabs[f]}
            </TabsTrigger>
          ))}
        </TabsList>
        {BRING_FORMATS.map(f => (
          <TabsContent key={f} value={f} className='bring-pane' forceMount>
            <Code
              lines={bring[f].code}
              label={t.bring.tabs[f]}
              scrolls
              className='bring-code'
            />
            <figure className='bring-show'>
              <div className='bring-stage'>
                <Still svg={bring[f].still} className='bring-diagram' />
              </div>
              <figcaption>
                <Words text={t.bring.captions[f]} />
              </figcaption>
            </figure>
          </TabsContent>
        ))}
      </Tabs>
      <p className='bring-read'>
        {t.bring.read}{' '}
        {(['mermaid', 'plantuml', 'drawio'] as const).map((f, i) => (
          <React.Fragment key={f}>
            {i > 0 ? ', ' : null}
            <Link href={LINKS[f]}>{t.bring.pages[f]}</Link>
          </React.Fragment>
        ))}
      </p>
    </Section>
  );
}

/* ---------------------------------------------------------------- rtl */

export function RightToLeft({
  lang,
  delivery,
}: {
  lang: Lang;
  delivery: Record<Lang, ShownBuilt>;
}): React.JSX.Element {
  const t = COPY[lang];
  const ref = React.useRef<HTMLDivElement>(null);
  const near = useNear(ref);
  const viewer = useModule(loadViewer, near);
  const [shown, setShown] = React.useState<Lang>(lang === 'ar' ? 'en' : 'ar');
  const Diagram = viewer?.Diagram;
  const drawn = delivery[shown];
  return (
    <Section
      id='arabic'
      title={t.rtl.title}
      body={t.rtl.body}
      tone='ochre'
      aside={
        <>
          <ToggleGroup
            type='single'
            value={shown}
            onValueChange={v => v && setShown(v as Lang)}
            aria-label={t.rtl.choose}
            className='rtl-pick'
            dir={lang === 'ar' ? 'rtl' : 'ltr'}
          >
            <ToggleGroupItem value='en' lang='en' data-rtl-choice='en'>
              {t.rtl.english}
            </ToggleGroupItem>
            <ToggleGroupItem value='ar' lang='ar' data-rtl-choice='ar'>
              {t.rtl.arabic}
            </ToggleGroupItem>
          </ToggleGroup>
          <FormatTabs
            key={shown}
            lang={lang}
            json={drawn.json}
            mermaid={drawn.mermaid}
            most={12}
            className='rtl-code'
          />
        </>
      }
    >
      <div
        className='rtl-stage'
        lang={shown}
        dir={shown === 'ar' ? 'rtl' : 'ltr'}
        ref={ref}
      >
        {Diagram ? (
          <Diagram
            key={shown}
            className='rtl-diagram'
            doc={drawn.doc}
            theme={viewer.LINEWEIGHT_THEME}
            transformScene={paint(DELIVERY_COLOURS)}
            title={t.rtl.title}
          />
        ) : (
          <Still svg={drawn.still} className='rtl-diagram' />
        )}
      </div>
    </Section>
  );
}

/* -------------------------------------------------------------- files */

/** Hands a file to the browser to save. */
function save(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/** What the site's check reads of the last file made. */
declare global {
  interface Window {
    homeExport?: { kind: string; bytes: number; head: string };
  }
}

export function Files({
  lang,
  still,
  snippets,
}: {
  lang: Lang;
  still: string;
  snippets: Record<'cli' | 'picture', CodeLines>;
}): React.JSX.Element {
  const t = COPY[lang];
  const ref = React.useRef<HTMLDivElement>(null);
  const near = useNear(ref);
  const viewer = useModule(loadViewer, near);
  const heroDoc = useHeroDoc();
  const scene = React.useRef<Scene | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [said, setSaid] = React.useState('');
  const make = async (kind: 'svg' | 'png') => {
    const drawn = scene.current;
    if (!drawn || busy || !viewer) return;
    setBusy(true);
    setSaid(t.files.working);
    try {
      const { pictureOf } = await import('./snippets/picture');
      const colors = document.documentElement.classList.contains('dark')
        ? 'dark'
        : 'light';
      const { svg, png } = await pictureOf(
        drawn,
        viewer.LINEWEIGHT_THEME,
        colors
      );
      const blob =
        kind === 'svg' ? new Blob([svg], { type: 'image/svg+xml' }) : png;
      const head = new Uint8Array(await blob.slice(0, 8).arrayBuffer());
      window.homeExport = {
        kind,
        bytes: blob.size,
        head: [...head].map(b => b.toString(16).padStart(2, '0')).join(''),
      };
      save(blob, `refund.${kind}`);
      setSaid(t.files.made(kind.toUpperCase(), t.bytes(blob.size)));
    } catch {
      setSaid(t.files.failed);
    } finally {
      setBusy(false);
    }
  };
  const Diagram = viewer?.Diagram;
  const onState = (s: { status: string; scene?: Scene }) => {
    if (s.status === 'ok' && s.scene) scene.current = s.scene;
  };
  return (
    <Section
      id='files'
      title={t.files.title}
      body={t.files.body}
      aside={
        <div className='files-do'>
          <div className='files-buttons'>
            <Button
              onClick={() => make('svg')}
              disabled={busy || !Diagram}
              data-export='svg'
            >
              <ExportIcon />
              {t.files.svg}
            </Button>
            <Button
              variant='plain'
              onClick={() => make('png')}
              disabled={busy || !Diagram}
              data-export='png'
            >
              <ExportIcon />
              {t.files.png}
            </Button>
          </div>
          <p className='files-said' role='status'>
            {said}
          </p>
          <p className='code-head-line'>{t.files.cli}</p>
          <Code lines={snippets.cli} />
          <p className='code-head-line'>{t.files.browser}</p>
          <Code lines={snippets.picture} />
        </div>
      }
    >
      <figure className='files-show' ref={ref}>
        <div className='files-stage'>
          {Diagram ? (
            heroDoc ? (
              <Diagram
                className='files-diagram'
                doc={heroDoc}
                theme={viewer.LINEWEIGHT_THEME}
                interactive={false}
                title={t.files.yours}
                onStateChange={onState}
              />
            ) : (
              <Diagram
                className='files-diagram'
                source={correctedMermaid(REPLY[lang])}
                streaming={false}
                theme={viewer.LINEWEIGHT_THEME}
                transformScene={paint(REPLY_COLOURS)}
                interactive={false}
                title={t.files.yours}
                onStateChange={onState}
              />
            )
          ) : (
            <Still svg={still} className='files-diagram' />
          )}
        </div>
        <figcaption>{t.files.yours}</figcaption>
      </figure>
    </Section>
  );
}
