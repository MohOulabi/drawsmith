/** What the person signed in may do with diagrams. */
export type Role = 'viewer' | 'editor';

// [!mark role:3] [!note Your server decides the role from its own sign-in. In a Vite app, ask it, such as fetch('/api/me'). It checks the role again on every save.]
export async function currentRole(): Promise<Role> {
  return 'editor';
}
