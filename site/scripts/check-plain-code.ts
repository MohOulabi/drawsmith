// No code block of a language the site colours is left uncoloured. Shiki
// leaves a line it could not read in time as one span in the code's plain
// ink, so such a line is the sign of a block coloured differently from one
// build to the next. Read from the built HTML, with no browser: a line of a
// coloured language that is one span in the block's plain ink, and holds
// what that language always colours, is a fault, as is a line of the home
// page's code with some runs coloured and others left bare.
//
// Part of the site's check (`check.ts`). Run alone on a build already in
// out/: `bun scripts/check-plain-code.ts` from `site/`.

import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

/** What each language always colours: a line of it in one plain span
 *  that matches has not been read. Markdown, MDX and HTML are left out,
 *  since their words between marks are plain ink by right. */
const ALWAYS_COLOURED: Record<string, RegExp> = {
  // A command's first word, a comment, a quote, a flag.
  sh: /^\s*[\w./@-]+\s|^\s*#|["'`]|\s--?\w/,
  // Any quote, number, bracket or keyword.
  json: /["\d[\]{}]|\b(true|false|null)\b/,
  css: /[{}:;]|^\s*[.#@]/,
};
const SCRIPT =
  /["'`]|[(){}<>=]|\b(import|export|const|let|var|function|return|type|interface|await|async|new|from)\b/;
for (const lang of ['ts', 'tsx', 'js', 'jsx', 'typescript', 'javascript'])
  ALWAYS_COLOURED[lang] = SCRIPT;
ALWAYS_COLOURED.bash = ALWAYS_COLOURED.sh as RegExp;
ALWAYS_COLOURED.shell = ALWAYS_COLOURED.sh as RegExp;

const ENTITIES: Record<string, string> = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#x27;': "'",
  '&#39;': "'",
};

function decoded(html: string): string {
  return html
    .replace(/<[^>]+>/g, '')
    .replace(/&(?:amp|lt|gt|quot|#x27|#39);/g, m => ENTITIES[m] ?? m);
}

/** The spans directly inside a line, as their style and their text. */
function tokensOf(line: string): { style: string; text: string }[] {
  const tokens: { style: string; text: string }[] = [];
  let i = 0;
  while (i < line.length) {
    const open = /^<span style="([^"]*)">/.exec(line.slice(i));
    if (!open) {
      // Anything that is not a token span (a link round a name, a note's
      // marker) is passed over whole.
      const next = line.indexOf('<span style="', i + 1);
      if (next < 0) break;
      i = next;
      continue;
    }
    let depth = 1;
    let j = i + open[0].length;
    while (depth > 0 && j < line.length) {
      const o = line.indexOf('<span', j);
      const c = line.indexOf('</span>', j);
      if (c < 0) break;
      if (o >= 0 && o < c) {
        depth++;
        j = o + 5;
      } else {
        depth--;
        j = c + 7;
      }
    }
    tokens.push({
      style: open[1] ?? '',
      text: decoded(line.slice(i + open[0].length, j - 7)),
    });
    i = j;
  }
  return tokens;
}

/** The lines of a block, each the HTML inside its `span.line`. */
function linesOf(code: string): string[] {
  const lines: string[] = [];
  const re = /<span class="line[^"]*"[^>]*>/g;
  for (let m = re.exec(code); m; m = re.exec(code)) {
    let depth = 1;
    let j = m.index + m[0].length;
    while (depth > 0 && j < code.length) {
      const o = code.indexOf('<span', j);
      const c = code.indexOf('</span>', j);
      if (c < 0) break;
      if (o >= 0 && o < c) {
        depth++;
        j = o + 5;
      } else {
        depth--;
        j = c + 7;
      }
    }
    lines.push(code.slice(m.index + m[0].length, j - 7));
    re.lastIndex = j;
  }
  return lines;
}

/** The plain ink of a block, as Shiki writes it on its `pre`. */
function inkOf(preStyle: string): string | undefined {
  return /--shiki-light:(#[0-9a-fA-F]+)/.exec(preStyle)?.[1]?.toLowerCase();
}

/** Each line of a coloured language that is one span in the plain ink and
 *  holds what that language colours, on one page. */
export function plainCodeLines(html: string): string[] {
  const found: string[] = [];
  const re =
    /<pre class="shiki[^"]*" style="([^"]*)"[^>]*data-language="([\w-]+)"[^>]*>([\s\S]*?)<\/pre>/g;
  for (let m = re.exec(html); m; m = re.exec(html)) {
    const [, preStyle = '', lang = '', body = ''] = m;
    const rule = ALWAYS_COLOURED[lang];
    const ink = inkOf(preStyle);
    if (!(rule && ink)) continue;
    for (const line of linesOf(body)) {
      const tokens = tokensOf(line);
      if (tokens.length !== 1) continue;
      const [only] = tokens as [{ style: string; text: string }];
      if (inkOf(only.style) !== ink) continue;
      if (rule.test(only.text)) found.push(`${lang}: ${only.text.trim()}`);
    }
  }
  // The home page colours its runs by class (`home/code.tsx`): a run is
  // left bare only in plain text, so a line that has coloured runs and a
  // bare one with words in it was cut short.
  const home = /<pre class="code[^"]*"[^>]*>([\s\S]*?)<\/pre>/g;
  for (let m = home.exec(html); m; m = home.exec(html)) {
    for (const line of linesOf(m[1] ?? '')) {
      const runs = [...line.matchAll(/<span([^>]*)>([^<]*)<\/span>/g)];
      const coloured = runs.some(r => /class="tk\d+"/.test(r[1] ?? ''));
      const bare = runs.filter(
        r => !/class=/.test(r[1] ?? '') && /\S/.test(r[2] ?? '')
      );
      if (coloured && bare.length)
        found.push(
          `home code: ${decoded(runs.map(r => r[2]).join('')).trim()}`
        );
    }
  }
  return found;
}

/** Every built HTML file under `dir`. */
function htmlFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return htmlFiles(path);
    return entry.name.endsWith('.html') ? [path] : [];
  });
}

/** The uncoloured lines of every page under `out`, each named by page,
 *  and how many coloured blocks were read. */
export function plainCodeProblems(out: string): {
  blocks: number;
  problems: string[];
} {
  let blocks = 0;
  const problems: string[] = [];
  for (const file of htmlFiles(out)) {
    const html = readFileSync(file, 'utf8');
    blocks += (html.match(/<pre class="shiki/g) ?? []).length;
    for (const line of plainCodeLines(html))
      problems.push(`/${relative(out, file)}: ${line}`);
  }
  return { blocks, problems };
}

if (import.meta.main) {
  const out = process.argv[2] ?? join(import.meta.dir, '..', 'out');
  const { blocks, problems } = plainCodeProblems(out);
  if (problems.length === 0)
    console.log(`✓ no line of the ${blocks} code blocks is left uncoloured`);
  else {
    console.log(`✗ ${problems.length} lines left uncoloured:`);
    for (const p of problems.slice(0, 40)) console.log(`   ${p}`);
    process.exitCode = 1;
  }
}
