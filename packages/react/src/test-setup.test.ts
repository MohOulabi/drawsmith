import { describe, expect, it, vi } from 'vitest';

// The waits test-setup.ts gives every test file.

describe('waiting in tests', () => {
  it('waits past the default second for something slow to start', async () => {
    const ready = Date.now() + 1_500;
    await vi.waitFor(() => expect(Date.now()).toBeGreaterThanOrEqual(ready));
  });

  it('fails a wait that never ends with what it was waiting for', async () => {
    const status = 'loading';
    await expect(
      vi.waitFor(() => expect(status, 'the first picture').toBe('ready'), {
        timeout: 100,
      })
    ).rejects.toThrow(
      /still not so after 100 ms: the first picture: expected 'loading' to be 'ready'/
    );
  });
});
