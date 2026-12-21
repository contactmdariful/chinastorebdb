import { Suspense, useState } from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { lazyWithRetry } from './lazyWithRetry';

afterEach(() => vi.restoreAllMocks());

describe('optional section import recovery', () => {
  it('loads normally without retrying a successful import', async () => {
    const factory = vi.fn().mockResolvedValue({ default: () => <div>Reviews loaded</div> });
    const Section = lazyWithRetry(factory, { delayMs: 0 });
    render(<Suspense fallback={null}><Section /></Suspense>);
    expect(await screen.findByText('Reviews loaded')).toBeInTheDocument();
    expect(factory).toHaveBeenCalledTimes(1);
  });

  it('recovers from a temporary download failure within the bounded retry limit', async () => {
    const factory = vi.fn()
      .mockRejectedValueOnce(new TypeError('Failed to fetch dynamically imported module'))
      .mockResolvedValue({ default: () => <div>Reviews recovered</div> });
    const Section = lazyWithRetry(factory, { delayMs: 0 });
    render(<Suspense fallback={null}><Section /></Suspense>);
    expect(await screen.findByText('Reviews recovered')).toBeInTheDocument();
    expect(factory).toHaveBeenCalledTimes(2);
  });

  it('keeps the parent interactive when a section download fails permanently', async () => {
    const error = new TypeError('Failed to fetch dynamically imported module');
    const factory = vi.fn().mockRejectedValue(error);
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const Section = lazyWithRetry(factory, { delayMs: 0 });
    function Page() {
      const [items, setItems] = useState(0);
      return <>
        <button onClick={() => setItems(items + 1)}>Add item</button>
        <output aria-label="Cart items">{items}</output>
        <Suspense fallback={<div>Loading section</div>}><Section /></Suspense>
      </>;
    }
    render(<Page />);
    await waitFor(() => expect(log).toHaveBeenCalledWith(
      '[lazyWithRetry] chunk failed to load after retries', error,
    ));
    expect(factory).toHaveBeenCalledTimes(3);
    expect(screen.queryByText('Loading section')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Add item' }));
    expect(screen.getByLabelText('Cart items')).toHaveTextContent('1');
  });
});