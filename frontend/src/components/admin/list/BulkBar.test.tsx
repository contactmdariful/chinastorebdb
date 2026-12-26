import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import BulkBar from './BulkBar';

describe('BulkBar', () => {
  const actions = [
    { key: 'a', label: 'Activate', onClick: vi.fn() },
    { key: 'd', label: 'Delete', danger: true, onClick: vi.fn() },
  ];

  it('shows nothing when no row is selected', () => {
    const { container } = render(<BulkBar count={0} noun="product" actions={actions} onClear={() => {}} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('sits in the page (not floating) with the count, Clear and the actions', () => {
    const onClear = vi.fn();
    render(<BulkBar count={3} noun="product" actions={actions} onClear={onClear} />);
    const bar = screen.getByRole('toolbar');
    expect(bar.className).not.toMatch(/fixed|bottom-/);
    expect(screen.getByText('3 selected')).toBeTruthy();
    fireEvent.click(screen.getByText('Activate'));
    expect(actions[0].onClick).toHaveBeenCalled();
    fireEvent.click(screen.getByText('Clear'));
    expect(onClear).toHaveBeenCalled();
  });
});
