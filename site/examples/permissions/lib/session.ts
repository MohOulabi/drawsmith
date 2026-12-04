/** What the person signed in may do with diagrams. */
export type Role = 'viewer' | 'editor';

// [!note Read the role from your own sign-in, on your server, never from the browser.]
export async function currentRole(): Promise<Role> {
  return 'editor';
}
