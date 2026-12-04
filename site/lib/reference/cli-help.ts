import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { CliCommand, CliFlag } from './model';

/*
 * The command line's page is made from its own help, as the built
 * command prints it: each command's usage, what it does and every flag
 * with what it says, so the page and `--help` cannot disagree.
 */

/** The repository's root, from the site's folder. */
const ROOT = join(process.cwd(), '..');

/** The help texts, in the order the page lists them, by the arguments
 *  that print each. */
const COMMANDS: readonly { name: string; argv: string[] }[] = [
  { name: 'drawsmith', argv: ['--help'] },
  { name: 'render', argv: ['render', '--help'] },
  { name: 'convert', argv: ['convert', '--help'] },
  { name: 'check', argv: ['check', '--help'] },
  { name: 'layout', argv: ['layout', '--help'] },
  { name: 'font add', argv: ['font', 'add', '--help'] },
];

/** An anchor for a command or one of its flags. */
function anchor(...parts: string[]): string {
  return parts
    .join('-')
    .replace(/[^A-Za-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .toLowerCase();
}

/** One help text read into its parts. */
export function readHelp(name: string, text: string): CliCommand {
  const lines = text.replace(/\n+$/, '').split('\n');
  const title = lines[0] ?? '';
  const at = (re: RegExp) => lines.findIndex(l => re.test(l));
  const usageAt = at(/^Usage:/);
  const usage: string[] = [];
  let i = usageAt + 1;
  for (; i < lines.length && lines[i]?.trim(); i++)
    usage.push((lines[i] ?? '').trim());
  const optionsAt = at(/^Options( for every command)?:/);
  // A lone `-` is standard input: written as code, so the site's
  // punctuation does not read it as a dash.
  const about = lines
    .slice(i, optionsAt < 0 ? lines.length : optionsAt)
    .join('\n')
    .replace(/\b(With|Use) -(\s)/g, '$1 `-`$2')
    .trim();
  const flags: CliFlag[] = [];
  let end = optionsAt;
  if (optionsAt >= 0) {
    let current: { flags: string; about: string[] } | undefined;
    const push = () => {
      if (!current) return;
      const longest =
        /--[a-z-]+/.exec(current.flags)?.[0] ?? current.flags.trim();
      flags.push({
        flags: current.flags,
        id: anchor(name, longest),
        // A value a flag takes, listed under it with what it means, keeps
        // a line of its own.
        about: current.about
          .map(l => l.replace(/\s+/g, ' ').trim())
          .filter(Boolean)
          .map(l => (/^[a-z0-9-]+ [A-Z]/.test(l) ? `\n${l}` : l))
          .join(' ')
          .replace(/ \n/g, '\n')
          .trim(),
      });
    };
    for (end = optionsAt + 1; end < lines.length; end++) {
      const line = lines[end] ?? '';
      if (!line.trim()) break;
      const flag = /^\s{2,6}(-[^\s].*?)(?:\s{2,}(.*))?$/.exec(line);
      if (flag && !/^\s{8,}/.test(line)) {
        push();
        current = { flags: (flag[1] ?? '').trim(), about: [flag[2] ?? ''] };
      } else
        current?.about.push(
          // Keep two spaces after a listed value, so it reads as one.
          /^\s{8,}[a-z0-9-]+\s{2,}/.test(line)
            ? line.trim().replace(/\s{2,}/, ' ')
            : line.trim()
        );
    }
    push();
  }
  return {
    name,
    id: anchor(name === 'drawsmith' ? 'every-command' : name),
    title,
    usage: usage.join('\n'),
    about,
    flags,
    after: optionsAt < 0 ? '' : lines.slice(end).join('\n').trim(),
  };
}

/** Every command's help, printed by the built command line. */
export async function readCliHelp(): Promise<CliCommand[]> {
  const cli = (await import(
    pathToFileURL(join(ROOT, 'packages/cli/dist/index.js')).href
  )) as {
    run: (
      argv: readonly string[],
      io: {
        cwd: string;
        githubActions: boolean;
        windows: boolean;
        readStdin(): Promise<string>;
        stdout(chunk: string | Uint8Array): void;
        stderr(text: string): void;
      }
    ) => Promise<number>;
  };
  const out: CliCommand[] = [];
  for (const command of COMMANDS) {
    let text = '';
    await cli.run(command.argv, {
      cwd: ROOT,
      githubActions: false,
      windows: false,
      readStdin: async () => '',
      stdout: chunk => {
        text += typeof chunk === 'string' ? chunk : '';
      },
      stderr: () => {},
    });
    out.push(readHelp(command.name, text));
  }
  return out;
}
