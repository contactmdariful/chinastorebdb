import { act } from 'react';
import { beforeAll, afterAll, describe, it, expect, vi } from 'vitest';
import { mountApplication } from './mountApplication';

describe('browser snapshot startup', () => {
  beforeAll(() => vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true));
  afterAll(() => vi.unstubAllGlobals());
  it('replaces a captured snapshot with current client state without hydration errors', async () => {
    const container = document.createElement('div');
    container.innerHTML = '<header>Cart: 0</header><section>Old banner</section>';
    document.body.append(container);
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    let root: ReturnType<typeof mountApplication> | undefined;
    try {
      await act(async () => {
        root = mountApplication(container, <><header>Cart: 1</header><section>Current banner</section></>);
      });
      expect(container.textContent).toBe('Cart: 1Current banner');
      expect(error.mock.calls.flat().join(' ')).not.toMatch(/hydration|did not match|#418|#423/i);
    } finally {
      await act(async () => root?.unmount());
      container.remove();
      error.mockRestore();
    }
  });

  it('boots into the requested page when hosting supplies a homepage snapshot', async () => {
    const container = document.createElement('div');
    container.innerHTML = '<h1>Homepage</h1>';
    let root: ReturnType<typeof mountApplication> | undefined;
    await act(async () => { root = mountApplication(container, <h1>Admin Login</h1>); });
    expect(container.querySelector('h1')?.textContent).toBe('Admin Login');
    await act(async () => root?.unmount());
  });
});