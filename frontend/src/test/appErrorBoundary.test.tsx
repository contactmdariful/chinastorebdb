import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter, Link, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import AppErrorBoundary from '@/components/common/AppErrorBoundary';
import { isChunkLoadError } from '@/lib/chunkLoadError';

function Boom(): JSX.Element { throw new Error('render exploded'); }

describe('AppErrorBoundary', () => {
  it('shows a recovery screen instead of blanking the site, and clears on navigation', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    render(
      <MemoryRouter initialEntries={['/bad']}>
        <Link to="/ok">go</Link>
        <AppErrorBoundary>
          <Routes>
            <Route path="/bad" element={<Boom />} />
            <Route path="/ok" element={<p>healthy page</p>} />
          </Routes>
        </AppErrorBoundary>
      </MemoryRouter>,
    );
    expect(screen.getByRole('alert')).toBeTruthy();
    expect(screen.getByText('go')).toBeTruthy(); // the rest of the app stays mounted
    fireEvent.click(screen.getByText('go'));
    expect(screen.getByText('healthy page')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
    spy.mockRestore();
  });

  it('recognises stale-deploy chunk errors only', () => {
    expect(isChunkLoadError(new TypeError('Failed to fetch dynamically imported module: /assets/Shop-abc.js'))).toBe(true);
    expect(isChunkLoadError(new Error('Loading chunk 12 failed'))).toBe(true);
    expect(isChunkLoadError(new Error('Cannot read properties of undefined'))).toBe(false);
  });
});
