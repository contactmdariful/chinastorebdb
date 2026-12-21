import { Node, mergeAttributes, type Extensions, type JSONContent } from '@tiptap/core';
import { NodeSelection } from '@tiptap/pm/state';
import Image from '@tiptap/extension-image';
import StarterKit from '@tiptap/starter-kit';
import { TextStyle, Color, FontSize } from '@tiptap/extension-text-style';
import Highlight from '@tiptap/extension-highlight';
import TextAlign from '@tiptap/extension-text-align';
import { Table, TableRow, TableHeader, TableCell } from '@tiptap/extension-table';
import { Placeholder } from '@tiptap/extensions';

export type ImageAlign = 'left' | 'center' | 'full';
export type ImageWidth = '50' | '75' | '100';
export type SpacerSize = 'sm' | 'md' | 'lg';

/** Insert a block after a selected image/video/spacer instead of replacing it. */
function insertBlock(content: JSONContent) {
  return ({ state, commands }: { state: { selection: unknown }; commands: { insertContent: (c: JSONContent) => boolean; insertContentAt: (p: number, c: JSONContent) => boolean } }) => {
    const selection = state.selection;
    return selection instanceof NodeSelection ? commands.insertContentAt(selection.to, content) : commands.insertContent(content);
  };
}

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    videoEmbed: {
      setVideoEmbed: (options: { src: string; provider: 'youtube' | 'facebook' }) => ReturnType;
    };
    spacer: {
      setSpacer: (size: SpacerSize) => ReturnType;
    };
  }
}

/** Image with alignment and width kept as data attributes (styled by .rich-description). */
export const DescriptionImage = Image.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      align: {
        default: 'center',
        parseHTML: (el) => el.getAttribute('data-align') || 'center',
        renderHTML: (attrs) => ({ 'data-align': attrs.align }),
      },
      width: {
        default: '100',
        parseHTML: (el) => el.getAttribute('data-width') || '100',
        renderHTML: (attrs) => ({ 'data-width': attrs.width }),
      },
    };
  },
}).configure({ inline: false, allowBase64: false });

/** Responsive 16:9 YouTube / Facebook player. */
export const VideoEmbed = Node.create({
  name: 'videoEmbed',
  group: 'block',
  atom: true,
  draggable: true,
  addAttributes() {
    return {
      src: { default: null },
      provider: { default: 'youtube' },
    };
  },
  parseHTML() {
    return [{
      tag: 'div[data-type="video"]',
      getAttrs: (el) => {
        const frame = (el as HTMLElement).querySelector('iframe');
        const src = frame?.getAttribute('src');
        return src ? { src, provider: (el as HTMLElement).getAttribute('data-video') || 'youtube' } : false;
      },
    }];
  },
  renderHTML({ node }) {
    return ['div', { 'data-type': 'video', 'data-video': node.attrs.provider },
      ['iframe', {
        src: node.attrs.src, frameborder: '0', allowfullscreen: 'true', loading: 'lazy',
        allow: 'accelerometer; encrypted-media; gyroscope; picture-in-picture; web-share',
        title: node.attrs.provider === 'facebook' ? 'Facebook video' : 'YouTube video',
      }]];
  },
  addCommands() {
    return {
      setVideoEmbed: (options) => insertBlock({ type: this.name, attrs: options }),
    };
  },
});

/** Empty vertical space (small / medium / large). */
export const Spacer = Node.create({
  name: 'spacer',
  group: 'block',
  atom: true,
  addAttributes() {
    return {
      size: {
        default: 'md',
        parseHTML: (el) => el.getAttribute('data-spacer') || 'md',
        renderHTML: (attrs) => ({ 'data-spacer': attrs.size }),
      },
    };
  },
  parseHTML() {
    return [{ tag: 'div[data-type="spacer"]' }];
  },
  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-type': 'spacer' })];
  },
  addCommands() {
    return {
      setSpacer: (size) => insertBlock({ type: this.name, attrs: { size } }),
    };
  },
});

/** Every extension the description editor uses (also used by tests). */
export function descriptionExtensions(placeholder = ''): Extensions {
  return [
    StarterKit.configure({
      heading: { levels: [2, 3, 4] },
      link: { openOnClick: false, autolink: true, protocols: ['mailto', 'tel'] },
      codeBlock: false, code: false,
    }),
    TextStyle, Color, FontSize,
    Highlight.configure({ multicolor: true }),
    TextAlign.configure({ types: ['heading', 'paragraph'] }),
    Table.configure({ resizable: false }), TableRow, TableHeader, TableCell,
    DescriptionImage, VideoEmbed, Spacer,
    Placeholder.configure({ placeholder }),
  ];
}
