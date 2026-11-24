/** Whether a file of an example is code a developer writes (and so may be
 *  the tab that opens), rather than data it reads. */
export function isCodeFile(file: string): boolean {
  return /\.(tsx|ts|jsx|js)$/.test(file);
}
