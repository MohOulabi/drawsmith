// What a check script reads from its command line.

/** The value given on the command line after `--<name>`, if any. */
export function argument(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}
