import { MERMAID_WRITE_TYPES } from '@drawsmith/core/mermaid/write';
import { PAPER_SIZES } from '@drawsmith/export/pdf';
import { describe, expect, it } from 'vitest';
import {
  helpText,
  MERMAID_TYPES,
  PAPERS,
  parseColors,
  parseCommandLine,
  UsageError,
} from './args';
import { INPUT_FORMATS } from './files';
import {
  CHECK_HELP,
  CONVERT_HELP,
  LAYOUT_HELP,
  RENDER_HELP,
  TOOL_HELP,
} from './help';

function usage(argv: string[]): string {
  try {
    parseCommandLine(argv);
  } catch (error) {
    if (error instanceof UsageError) return error.message;
    throw error;
  }
  throw new Error(`${argv.join(' ')} was read without a usage error`);
}

describe('the Mermaid types --type takes', () => {
  it('are the ones toMermaid writes', () => {
    expect([...MERMAID_TYPES]).toEqual([...MERMAID_WRITE_TYPES]);
  });
});

describe('the papers --paper takes', () => {
  it('are fit and the sheets the PDF writer has', () => {
    expect([...PAPERS]).toEqual(['fit', ...Object.keys(PAPER_SIZES)]);
  });
});

describe('--from', () => {
  it('reads the same formats on every command', () => {
    for (const command of ['render', 'convert', 'check', 'layout'])
      for (const from of INPUT_FORMATS) {
        const argv = [command, 'a.txt', '--from', from];
        if (command === 'convert') argv.push('--to', 'json');
        expect(parseCommandLine(argv)).toMatchObject({ command, from });
      }
  });

  it('refuses a name that is not a format, naming the formats', () => {
    for (const command of ['render', 'check', 'layout'])
      expect(usage([command, 'a.txt', '--from', 'visio'])).toBe(
        `--from must be one of ${INPUT_FORMATS.join(', ')}, not "visio".`
      );
  });

  it('is described once, among the options for every command', () => {
    expect(TOOL_HELP).toContain('--from <format>');
    for (const help of [RENDER_HELP, CONVERT_HELP, CHECK_HELP, LAYOUT_HELP])
      expect(help).not.toContain('--from');
  });
});

describe('parseCommandLine', () => {
  it('reads render with every option', () => {
    expect(
      parseCommandLine([
        'render',
        'docs/**/*.mmd',
        '-',
        '--out',
        'img',
        '--colors',
        'light, dark,light',
        '--no-background',
        '--direction',
        'lr',
        '--title',
        'Checkout',
        '--strict',
        '-q',
      ])
    ).toEqual({
      command: 'render',
      files: ['docs/**/*.mmd', '-'],
      quiet: true,
      json: false,
      verbose: false,
      packs: [],
      out: 'img',
      colors: ['light', 'dark'],
      background: false,
      direction: 'LR',
      title: 'Checkout',
      format: 'svg',
      fallbackFonts: [],
      strict: true,
    });
  });

  it('gives render its defaults', () => {
    expect(parseCommandLine(['render', 'a.mmd'])).toMatchObject({
      colors: ['system'],
      background: true,
      format: 'svg',
      strict: false,
    });
    expect(
      parseCommandLine(['render', 'a.mmd', '--direction', 'TD'])
    ).toMatchObject({
      direction: 'TB',
    });
  });

  it('reads png with a scale, and refuses a scale for svg', () => {
    expect(
      parseCommandLine(['render', 'a.mmd', '--to', 'png', '--scale', '2'])
    ).toMatchObject({ format: 'png', scale: 2 });
    expect(usage(['render', 'a.mmd', '--scale', '2'])).toBe(
      '--scale applies only with --to png.'
    );
    expect(usage(['render', 'a.mmd', '--to', 'png', '--scale', '0'])).toMatch(
      /^--scale must be a number above 0/
    );
    expect(
      usage(['render', 'a.mmd', '--to', 'png', '--colors', 'page'])
    ).toMatch(/^A PNG needs colours of its own/);
  });

  it('reads fallback fonts for png, one or more, and refuses them for svg', () => {
    expect(
      parseCommandLine([
        'render',
        'a.mmd',
        '--to',
        'png',
        '--fallback-font',
        'cjk.ttf',
        '--fallback-font',
        'brand.otf',
      ])
    ).toMatchObject({ fallbackFonts: ['cjk.ttf', 'brand.otf'] });
    expect(parseCommandLine(['render', 'a.mmd'])).toMatchObject({
      fallbackFonts: [],
    });
    expect(usage(['render', 'a.mmd', '--fallback-font', 'cjk.ttf'])).toBe(
      '--fallback-font applies only with --to png or pdf: an SVG names its fonts and whatever shows it draws them with its own.'
    );
    expect(
      usage(['render', 'a.mmd', '--to', 'png', '--fallback-font'])
    ).toMatch(/^The option --fallback-font <value> needs a value/);
  });

  it('reads pdf with a paper, and refuses a paper for anything else', () => {
    expect(
      parseCommandLine(['render', 'a.mmd', '--to', 'pdf', '--paper', 'a4'])
    ).toMatchObject({ format: 'pdf', paper: 'a4' });
    expect(parseCommandLine(['render', 'a.mmd', '--to', 'pdf'])).toMatchObject({
      format: 'pdf',
    });
    expect(usage(['render', 'a.mmd', '--to', 'png', '--paper', 'a4'])).toBe(
      '--paper applies only with --to pdf.'
    );
    expect(usage(['render', 'a.mmd', '--to', 'pdf', '--paper', 'a5'])).toMatch(
      /--paper/
    );
    expect(
      usage(['render', 'a.mmd', '--to', 'pdf', '--colors', 'page'])
    ).toMatch(/^A PDF needs colours of its own/);
    expect(
      parseCommandLine([
        'render',
        'a.mmd',
        '--to',
        'pdf',
        '--fallback-font',
        'cjk.ttf',
      ])
    ).toMatchObject({ fallbackFonts: ['cjk.ttf'] });
  });

  it('reads the other commands', () => {
    expect(
      parseCommandLine(['convert', 'a.mmd', '--to', 'json'])
    ).toMatchObject({ command: 'convert', to: 'json', strict: false });
    expect(
      parseCommandLine(['convert', 'a.json', '--to', 'mermaid', '--type', 'c4'])
    ).toMatchObject({ command: 'convert', to: 'mermaid', type: 'c4' });
    expect(
      parseCommandLine(['convert', 'a.mmd', '--to', 'drawio'])
    ).toMatchObject({ command: 'convert', to: 'drawio' });
    expect(
      parseCommandLine(['convert', 'a.json', '--to', 'mermaid'])
    ).not.toHaveProperty('type');
    expect(parseCommandLine(['check', 'a.json', '--json'])).toMatchObject({
      command: 'check',
      json: true,
    });
    expect(
      parseCommandLine(['layout', 'a.json', '-w', '--fresh'])
    ).toMatchObject({ command: 'layout', write: true, fresh: true });
  });

  it('says render writes SVG, PNG and PDF', () => {
    expect(TOOL_HELP).toContain(
      'render    Draw Mermaid files and Drawsmith documents as SVG, PNG or PDF.'
    );
    expect(RENDER_HELP.split('\n')[0]).toBe(
      'drawsmith render: draw diagrams as SVG, PNG or PDF files.'
    );
    expect(RENDER_HELP.replace(/\s+/g, ' ')).toContain(
      'flow.mmd gives flow.svg, or flow.png with --to png and flow.pdf with --to pdf'
    );
  });

  it('answers help and version before anything else', () => {
    expect(parseCommandLine([])).toEqual({
      command: 'help',
      text: TOOL_HELP,
      json: false,
    });
    expect(parseCommandLine(['--help'])).toMatchObject({ text: TOOL_HELP });
    expect(parseCommandLine(['help', 'render'])).toMatchObject({
      text: RENDER_HELP,
    });
    expect(parseCommandLine(['check', '--help'])).toMatchObject({
      text: CHECK_HELP,
    });
    expect(parseCommandLine(['--version'])).toEqual({
      command: 'version',
      json: false,
    });
    expect(parseCommandLine(['render', '-v'])).toMatchObject({
      command: 'version',
    });
  });

  it('says plainly what is wrong with a command line', () => {
    expect(usage(['draw', 'a.mmd'])).toBe(
      'There is no command called "draw". The commands are render, convert, check, layout.'
    );
    expect(usage(['--out', 'x'])).toBe(
      'Name a command before the options: render, convert, check, layout.'
    );
    expect(usage(['render', 'a.mmd', '--bogus'])).toBe(
      'Unknown option --bogus. See drawsmith render --help.'
    );
    expect(usage(['render', 'a.mmd', '--out'])).toBe(
      'The option -o, --out <value> needs a value. See drawsmith render --help.'
    );
    expect(usage(['render'])).toBe(
      'Name at least one file or pattern. See drawsmith render --help.'
    );
    expect(usage(['render', 'a.mmd', '--colors', 'sepia'])).toBe(
      '--colors must be one of light, dark, system, page, not "sepia".'
    );
    expect(usage(['render', 'a.mmd', '--direction', 'up'])).toBe(
      '--direction must be one of TB, BT, LR, RL, not "UP".'
    );
    expect(usage(['convert', 'a.mmd'])).toBe(
      'convert needs --to mermaid, --to json or --to drawio.'
    );
    expect(usage(['convert', 'a.mmd', '--to', 'svg'])).toBe(
      '--to must be one of mermaid, json, drawio, not "svg".'
    );
    expect(
      usage(['convert', 'a.json', '--to', 'mermaid', '--type', 'gantt'])
    ).toBe(
      '--type must be one of flowchart, sequence, class, er, state, mindmap, architecture, requirement, timeline, c4, journey, kanban, not "gantt".'
    );
    expect(usage(['convert', 'a.mmd', '--to', 'json', '--type', 'state'])).toBe(
      '--type names a Mermaid type, so it goes with --to mermaid.'
    );
    expect(
      usage(['convert', 'a.mmd', '--to', 'drawio', '--type', 'state'])
    ).toBe('--type names a Mermaid type, so it goes with --to mermaid.');
    expect(usage(['layout', 'a.json', '--write', '--out', 'x'])).toBe(
      'Give --write or --out, not both.'
    );
    expect(usage(['check', 'a.json', '--to', 'json'])).toBe(
      'Unknown option --to. See drawsmith check --help.'
    );
    expect(usage(['help', 'draw'])).toMatch(/^There is no command called/);
  });
});

describe('parseColors', () => {
  it('keeps the order given and drops repeats and blanks', () => {
    expect(parseColors('dark,,light,dark')).toEqual(['dark', 'light']);
    expect(parseColors(undefined)).toEqual(['system']);
    expect(() => parseColors(',')).toThrow(UsageError);
  });
});

describe('help', () => {
  it('has two examples for the tool and for each command, and no em dashes', () => {
    for (const command of [undefined, 'render', 'convert', 'check', 'layout']) {
      const text = helpText(command);
      const examples = text.split('Examples:\n')[1] ?? '';
      expect(
        examples
          .split('\n')
          .filter(
            line => line.startsWith('  drawsmith ') || line.startsWith('  cat ')
          ),
        command
      ).toHaveLength(2);
      expect(text).not.toContain(String.fromCharCode(0x2014));
      for (const line of text.split('\n'))
        expect(line.length, `${command}: ${line}`).toBeLessThanOrEqual(80);
    }
  });
});
