import { render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import {
  descriptionHtmlUpdate, hasDescriptionContent, renderDescriptionHtml, sanitizeDescriptionHtml,
} from '@/lib/richDescription';
import { parseVideoUrl } from '@/lib/descriptionEmbeds';
import { imageUploadDimensions } from '@/lib/prepareImageUpload';
import { clearDescriptionDraft, readDescriptionDraft, writeDescriptionDraft } from '@/lib/descriptionDraft';

vi.mock('@/contexts/LanguageContext', () => ({ useLanguage: () => ({ t: (k: string) => k }) }));
vi.mock('@/hooks/use-mobile', () => ({ useIsMobile: () => false }));

describe('rich description sanitizer', () => {
  it('keeps editor formatting', () => {
    const html = '<h2 style="text-align: center">শিরোনাম</h2><p><strong>b</strong><em>i</em><u>u</u><s>s</s>'
      + '<span style="color: #EC6A13; font-size: 1.25em">রং</span><mark data-color="#FEF08A" style="background-color: #FEF08A">h</mark></p>'
      + '<ul><li><p>a</p></li></ul><blockquote><p>q</p></blockquote><hr>'
      + '<table><tbody><tr><th><p>k</p></th><td colspan="1"><p>v</p></td></tr></tbody></table>';
    const out = sanitizeDescriptionHtml(html);
    expect(out).toContain('<h2 style="text-align: center">');
    expect(out).toContain('color: #EC6A13; font-size: 1.25em');
    expect(out).toContain('<mark data-color="#FEF08A" style="background-color: #FEF08A">');
    for (const tag of ['<strong>', '<em>', '<u>', '<s>', '<ul>', '<blockquote>', '<hr>', '<table>', '<th>']) {
      expect(out).toContain(tag);
    }
  });

  it('removes scripts, handlers, unknown styles and javascript links', () => {
    const out = sanitizeDescriptionHtml('<p onclick="x()" style="position:fixed;color:#f00;background:url(x)">t</p>'
      + '<script>alert(1)</script><a href="javascript:alert(1)">x</a><img src="http://x/a.png" onerror="x">'
      + '<span style="font-size: 99px">big</span><object data="x"></object>');
    expect(out).not.toMatch(/script|onclick|onerror|javascript|position|url\(|object|99px/);
    expect(out).toContain('color: #f00');
    expect(out).not.toContain('<img');
  });

  it('allows only YouTube / Facebook iframes', () => {
    const yt = '<div data-type="video" data-video="youtube"><iframe src="https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ"></iframe></div>';
    const fb = '<div data-type="video" data-video="facebook"><iframe src="https://www.facebook.com/plugins/video.php?href=https%3A%2F%2Fwww.facebook.com%2Fx%2Fvideos%2F1&show_text=false"></iframe></div>';
    const evil = '<iframe src="https://evil.example/embed/x"></iframe><iframe src="https://www.youtube.com.evil.io/embed/abcdefg"></iframe>';
    expect(sanitizeDescriptionHtml(yt)).toContain('youtube-nocookie.com/embed/dQw4w9WgXcQ');
    expect(sanitizeDescriptionHtml(fb)).toContain('facebook.com/plugins/video.php');
    expect(sanitizeDescriptionHtml(evil)).not.toContain('<iframe');
  });

  it('forces safe rel on new-tab links and keeps image attributes', () => {
    const out = sanitizeDescriptionHtml('<a href="https://chinastorebdb.com" target="_blank" rel="opener">x</a>'
      + '<img src="https://x.supabase.co/a.webp" alt="ছবি" data-align="center" data-width="75" data-align2="x">'
      + '<div data-type="spacer" data-spacer="lg"></div><img src="https://x/b.webp" data-width="33">');
    expect(out).toContain('rel="noopener noreferrer nofollow"');
    expect(out).toContain('data-align="center"');
    expect(out).toContain('data-width="75"');
    expect(out).toContain('data-spacer="lg"');
    expect(out).not.toContain('data-width="33"');
  });

  it('renders lazy images and scrollable tables', () => {
    const out = renderDescriptionHtml('<p>x</p><img src="https://x/a.webp" alt="a"><table><tbody><tr><td>1</td></tr></tbody></table>');
    expect(out).toContain('loading="lazy"');
    expect(out).toContain('<div class="rd-table-scroll"><table>');
  });

  it('detects empty editor output', () => {
    expect(hasDescriptionContent('<p></p>')).toBe(false);
    expect(hasDescriptionContent('<p>&nbsp;</p>')).toBe(false);
    expect(hasDescriptionContent('<p><img src="https://x/a.webp"></p>')).toBe(true);
    expect(hasDescriptionContent('<p>লেখা</p>')).toBe(true);
  });

  it('writes description_html only when the editor changed it', () => {
    expect(descriptionHtmlUpdate('', null)).toEqual({});
    expect(descriptionHtmlUpdate('<p>a</p>', '<p>a</p>')).toEqual({});
    expect(descriptionHtmlUpdate('<p>b</p>', '<p>a</p>')).toEqual({ description_html: '<p>b</p>' });
    expect(descriptionHtmlUpdate('<p></p>', '<p>a</p>')).toEqual({ description_html: null });
  });
});

describe('product page description', () => {
  it('uses the rich description and falls back to the legacy one', async () => {
    const { default: ProductTabs } = await import('@/components/product/ProductTabs');
    const rich = render(<ProductTabs description="<p>পুরনো</p>" descriptionHtml='<p>নতুন</p><script>x</script>' />);
    expect(rich.container.querySelector('.rich-description')?.innerHTML).toBe('<p>নতুন</p>');
    expect(rich.container.textContent).not.toContain('পুরনো');
    rich.unmount();
    const legacy = render(<ProductTabs description="<p>পুরনো</p>" descriptionHtml="<p></p>" />);
    expect(legacy.container.querySelector('.rich-description')?.innerHTML).toBe('<p>পুরনো</p>');
    legacy.unmount();
    const plain = render(<ProductTabs description={'লাইন ১\nলাইন ২'} />);
    const text = plain.container.querySelector('.whitespace-pre-line');
    expect(text?.textContent).toBe('লাইন ১\nলাইন ২');
  });
});

describe('description editor helpers', () => {
  it('turns YouTube and Facebook links into embeds', () => {
    expect(parseVideoUrl('https://youtu.be/dQw4w9WgXcQ?t=3')?.src).toBe('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ');
    expect(parseVideoUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ')?.provider).toBe('youtube');
    expect(parseVideoUrl('https://youtube.com/shorts/dQw4w9WgXcQ')?.src).toContain('/embed/dQw4w9WgXcQ');
    const fb = parseVideoUrl('https://www.facebook.com/zabely/videos/1234567890/');
    expect(fb?.provider).toBe('facebook');
    expect(sanitizeDescriptionHtml(`<iframe src="${fb?.src}"></iframe>`)).toContain('<iframe');
    expect(parseVideoUrl('https://vimeo.com/1')).toBeNull();
    expect(parseVideoUrl('not a url')).toBeNull();
  });

  it('limits description images to 1200 px width', () => {
    expect(imageUploadDimensions(3000, 2000, { maxWidth: 1200 })).toEqual({ width: 1200, height: 800 });
    expect(imageUploadDimensions(800, 2400, { maxWidth: 1200 })).toEqual({ width: 800, height: 2400 });
    expect(imageUploadDimensions(4000, 2000)).toEqual({ width: 1600, height: 800 });
  });

  it('stores drafts per product', () => {
    writeDescriptionDraft('p1', '<p>x</p>', 1000);
    expect(readDescriptionDraft('p1')).toEqual({ html: '<p>x</p>', savedAt: 1000 });
    expect(readDescriptionDraft('p2')).toBeNull();
    clearDescriptionDraft('p1');
    expect(readDescriptionDraft('p1')).toBeNull();
  });
});

describe('editor output survives the sanitizer', () => {
  it('keeps every feature the toolbar produces', async () => {
    const { Editor } = await import('@tiptap/core');
    const { descriptionExtensions } = await import('@/components/admin/description/extensions');
    const editor = new Editor({ extensions: descriptionExtensions(), content: '<p>start</p>' });
    editor.chain()
      .setContent('<h3>শিরোনাম</h3><p>লেখা</p>')
      .setTextSelection({ from: 1, to: 4 }).setTextAlign('center')
      .setTextSelection({ from: 12, to: 15 }).toggleBold().toggleItalic().toggleUnderline().toggleStrike()
      .setColor('#EC6A13').setFontSize('1.25em').setHighlight({ color: '#FEF08A' })
      .setLink({ href: 'https://chinastorebdb.com', target: '_blank' })
      .focus('end').insertContent('<ul><li><p>a</p></li></ul><blockquote><p>q</p></blockquote>')
      .setHorizontalRule()
      .insertTable({ rows: 2, cols: 2, withHeaderRow: true })
      .run();
    editor.chain().focus('end').setImage({ src: 'https://x.supabase.co/storage/v1/object/public/product-description-images/a.webp', alt: 'ছবি' }).run();
    let imagePos = -1;
    editor.state.doc.descendants((node, pos) => { if (node.type.name === 'image') imagePos = pos; });
    editor.chain().setNodeSelection(imagePos).updateAttributes('image', { align: 'left', width: '50' }).run();
    editor.chain().focus('end').setVideoEmbed({ provider: 'youtube', src: 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ' }).setSpacer('lg').run();
    const html = editor.getHTML();
    const clean = sanitizeDescriptionHtml(html);
    for (const part of ['text-align: center', '<strong>', '<em>', '<u>', '<s>', 'color: rgb(236, 106, 19)', 'font-size: 1.25em',
      'data-color="#FEF08A"', 'target="_blank"', '<ul>', '<blockquote>', '<hr>', '<table', '<th',
      'data-align="left"', 'data-width="50"', 'alt="ছবি"', 'youtube-nocookie.com/embed/dQw4w9WgXcQ',
      'data-type="video"', 'data-spacer="lg"']) {
      expect(clean, part).toContain(part);
    }
    // Re-loading saved HTML into the editor keeps it stable.
    editor.commands.setContent(clean);
    expect(sanitizeDescriptionHtml(editor.getHTML())).toBe(clean);
    editor.destroy();
  });
});

describe('product page description rendering (HTML vs plain text)', () => {
  it('renders HTML and keeps the requested tags', async () => {
    const { productDescription } = await import('@/lib/richDescription');
    const view = productDescription(null, '<h2>শিরোনাম</h2><p>লেখা <b>বোল্ড</b> <del>পুরনো</del><br>নতুন লাইন</p><hr><table><thead><tr><th>ক</th></tr></thead><tbody><tr><td>খ</td></tr></tbody></table><img src="https://x/a.webp" alt="ছবি"><a href="https://chinastorebdb.com">লিংক</a><script>x()</script>');
    expect(view.kind).toBe('html');
    const html = view.kind === 'html' ? view.html : '';
    for (const part of ['<h2>', '<b>', '<del>', '<br>', '<hr>', '<thead>', '<td>', 'alt="ছবি"', 'href="https://chinastorebdb.com"', 'rd-table-scroll']) expect(html).toContain(part);
    expect(html).not.toContain('script');
  });

  it('renders plain text with its line breaks', async () => {
    const { productDescription } = await import('@/lib/richDescription');
    expect(productDescription('', 'প্রথম লাইন\nদ্বিতীয় লাইন')).toEqual({ kind: 'text', text: 'প্রথম লাইন\nদ্বিতীয় লাইন' });
    expect(productDescription(null, '   ')).toEqual({ kind: 'empty' });
  });

  it('renders HTML that was saved as visible text instead of showing the tags', async () => {
    const { productDescription } = await import('@/lib/richDescription');
    const escaped = productDescription(null, '&lt;h2&gt;শিরোনাম&lt;/h2&gt;&lt;p&gt;লেখা&lt;/p&gt;');
    expect(escaped).toEqual({ kind: 'html', html: '<h2>শিরোনাম</h2><p>লেখা</p>' });
    const pastedIntoEditor = productDescription('<p>&lt;h3&gt;সাইজ&lt;/h3&gt;&lt;ul&gt;&lt;li&gt;বড়&lt;/li&gt;&lt;/ul&gt;</p>', null);
    expect(pastedIntoEditor).toEqual({ kind: 'html', html: '<h3>সাইজ</h3><ul><li>বড়</li></ul>' });
  });

  it('keeps Google Docs structure and bold, drops its page styling', async () => {
    const { productDescription } = await import('@/lib/richDescription');
    const view = productDescription(null, '<h1 style="font-size:23pt;font-family:Arial">টাইটেল</h1><p><span style="font-weight:700;font-size:11pt;background-color:transparent;color:#000000">বোল্ড</span></p>');
    const html = view.kind === 'html' ? view.html : '';
    expect(html).toContain('<h2>টাইটেল</h2>');
    expect(html).toContain('font-weight: 700');
    expect(html).not.toMatch(/23pt|Arial|11pt|transparent/);
  });
});
