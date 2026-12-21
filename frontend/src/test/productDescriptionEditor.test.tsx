import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const update = vi.fn(() => ({ eq: vi.fn(async () => ({ error: null })) }));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: { from: vi.fn(() => ({ update })), storage: { from: vi.fn() } },
}));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: vi.fn() }) }));

import ProductDescriptionEditor from '@/components/admin/description/ProductDescriptionEditor';
import { readDescriptionDraft, writeDescriptionDraft } from '@/lib/descriptionDraft';

describe('ProductDescriptionEditor', () => {
  afterEach(() => { localStorage.clear(); vi.useRealTimers(); update.mockClear(); });

  it('starts from the legacy description when description_html is empty', async () => {
    const onChange = vi.fn();
    const { container } = render(<ProductDescriptionEditor value={null} legacyHtml="<p>পুরনো বিবরণ</p>" productId="p1" onChange={onChange} />);
    await waitFor(() => expect(container.querySelector('.ProseMirror')?.textContent).toContain('পুরনো বিবরণ'));
    // Nothing is written until the admin edits.
    expect(onChange).not.toHaveBeenCalled();
  });

  it('saves sanitized HTML to description_html and offers stored drafts', async () => {
    writeDescriptionDraft('p2', '<p>ড্রাফট</p>');
    render(<ProductDescriptionEditor value="<p>সেভ করা</p>" productId="p2" onChange={vi.fn()} />);
    await screen.findByText('Restore');
    fireEvent.click(screen.getByText('Restore'));
    const save = await screen.findByRole('button', { name: /^Save$/ });
    await act(async () => { fireEvent.click(save); });
    expect(update).toHaveBeenCalledWith({ description_html: '<p>ড্রাফট</p>' });
    expect(readDescriptionDraft('p2')).toBeNull();
  });

  it('shows the same rendering in the preview', async () => {
    render(<ProductDescriptionEditor value="<p>প্রিভিউ</p>" productId="p3" onChange={vi.fn()} />);
    await screen.findByText(/Edit/);
    fireEvent.click(screen.getAllByRole('button').find((b) => b.querySelector('.lucide-smartphone'))!);
    const frame = await screen.findByTitle('Description preview');
    expect(frame.getAttribute('srcdoc')).toContain('<p>প্রিভিউ</p>');
    expect(frame.getAttribute('srcdoc')).toContain('rich-description');
  });
});

describe('ProductDescriptionEditor HTML mode', () => {
  it('pastes raw HTML into a tall monospace textarea and saves it sanitized', async () => {
    const onChange = vi.fn();
    render(<ProductDescriptionEditor value="<p>আগের</p>" productId="p9" onChange={onChange} />);
    fireEvent.click(await screen.findByRole('button', { name: /HTML/ }));
    const box = screen.getByLabelText('Description HTML') as HTMLTextAreaElement;
    expect(box.rows).toBeGreaterThanOrEqual(20);
    expect(box.className).toContain('font-mono');
    expect(box.value).toBe('<p>আগের</p>');
    fireEvent.change(box, { target: { value: '<h2>নতুন</h2><script>x()</script>' } });
    expect(onChange).toHaveBeenLastCalledWith('<h2>নতুন</h2>');
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /^Save$/ })); });
    expect(update).toHaveBeenCalledWith({ description_html: '<h2>নতুন</h2>' });
  });
});
