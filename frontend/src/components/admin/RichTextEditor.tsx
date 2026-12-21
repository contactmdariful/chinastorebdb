import { useRef, useEffect, useCallback } from 'react';
import { Bold, Italic, Underline, Heading2, Heading3, List, ListOrdered, Redo, Undo, Code, FileCode2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

interface RichTextEditorProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
}

const RichTextEditor = ({ value, onChange, placeholder = 'Write description...', className }: RichTextEditorProps) => {
  const editorRef = useRef<HTMLDivElement>(null);
  const isInternalChange = useRef(false);

  // Set initial content
  useEffect(() => {
    if (editorRef.current && !isInternalChange.current) {
      if (editorRef.current.innerHTML !== value) {
        editorRef.current.innerHTML = value || '';
      }
    }
  }, [value]);

  const handleInput = useCallback(() => {
    if (editorRef.current) {
      isInternalChange.current = true;
      const html = editorRef.current.innerHTML;
      if (html === '<br>' || html === '<div><br></div>') {
        onChange('');
      } else {
        onChange(html);
      }
      isInternalChange.current = false;
    }
  }, [onChange]);

  const execCommand = (command: string, value?: string) => {
    editorRef.current?.focus();
    document.execCommand(command, false, value);
    handleInput();
  };

  const insertInlineCode = () => {
    const editor = editorRef.current;
    if (!editor) return;
    editor.focus();

    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0) return;

    const range = selection.getRangeAt(0);
    const selectedText = range.toString();

    if (selectedText) {
      // Wrap selection in <code>
      const code = document.createElement('code');
      code.className = 'inline-code';
      code.textContent = selectedText;
      range.deleteContents();
      range.insertNode(code);
      // Move cursor after the code element
      range.setStartAfter(code);
      range.collapse(true);
      selection.removeAllRanges();
      selection.addRange(range);
    } else {
      // Insert empty code element with placeholder
      const code = document.createElement('code');
      code.className = 'inline-code';
      code.textContent = 'code';
      range.insertNode(code);
      // Select the placeholder text
      range.selectNodeContents(code);
      selection.removeAllRanges();
      selection.addRange(range);
    }
    handleInput();
  };

  const insertCodeBlock = () => {
    const editor = editorRef.current;
    if (!editor) return;
    editor.focus();

    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0) return;

    const range = selection.getRangeAt(0);
    const selectedText = range.toString();

    // Create pre > code structure
    const pre = document.createElement('pre');
    pre.className = 'code-block';
    const code = document.createElement('code');
    code.textContent = selectedText || '// Your code here';
    pre.appendChild(code);

    // Insert a line break after the code block so user can continue typing
    const br = document.createElement('br');

    range.deleteContents();
    range.insertNode(br);
    range.insertNode(pre);

    // Move cursor after the block
    range.setStartAfter(br);
    range.collapse(true);
    selection.removeAllRanges();
    selection.addRange(range);

    handleInput();
  };

  const toolbarButtons = [
    { icon: Bold, command: 'bold', label: 'Bold' },
    { icon: Italic, command: 'italic', label: 'Italic' },
    { icon: Underline, command: 'underline', label: 'Underline' },
    { icon: Heading2, command: 'formatBlock', value: 'h2', label: 'Heading 2' },
    { icon: Heading3, command: 'formatBlock', value: 'h3', label: 'Heading 3' },
    { icon: List, command: 'insertUnorderedList', label: 'Bullet List' },
    { icon: ListOrdered, command: 'insertOrderedList', label: 'Numbered List' },
  ];

  return (
    <div className={cn('border rounded-md overflow-hidden', className)}>
      {/* Toolbar */}
      <div className="flex flex-wrap gap-0.5 p-1.5 border-b bg-muted/50">
        {toolbarButtons.map((btn) => (
          <Button
            key={btn.command + (btn.value || '')}
            type="button"
            variant="ghost"
            size="sm"
            className="h-8 w-8 p-0"
            title={btn.label}
            onMouseDown={(e) => {
              e.preventDefault();
              if (btn.value) {
                execCommand(btn.command, btn.value);
              } else {
                execCommand(btn.command);
              }
            }}
          >
            <btn.icon className="h-4 w-4" />
          </Button>
        ))}

        <div className="w-px h-6 bg-border mx-1 self-center" />

        {/* Inline Code Button */}
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-8 w-8 p-0"
          title="Inline Code"
          onMouseDown={(e) => {
            e.preventDefault();
            insertInlineCode();
          }}
        >
          <Code className="h-4 w-4" />
        </Button>

        {/* Code Block Button */}
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-8 w-8 p-0"
          title="Code Block"
          onMouseDown={(e) => {
            e.preventDefault();
            insertCodeBlock();
          }}
        >
          <FileCode2 className="h-4 w-4" />
        </Button>

        <div className="w-px h-6 bg-border mx-1 self-center" />

        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-8 w-8 p-0"
          title="Undo"
          onMouseDown={(e) => {
            e.preventDefault();
            execCommand('undo');
          }}
        >
          <Undo className="h-4 w-4" />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-8 w-8 p-0"
          title="Redo"
          onMouseDown={(e) => {
            e.preventDefault();
            execCommand('redo');
          }}
        >
          <Redo className="h-4 w-4" />
        </Button>
      </div>

      {/* Editor */}
      <div
        ref={editorRef}
        contentEditable
        onInput={handleInput}
        data-placeholder={placeholder}
        className={cn(
          'min-h-[120px] px-3 py-2 text-sm outline-none',
          'prose prose-sm max-w-none',
          '[&:empty]:before:content-[attr(data-placeholder)] [&:empty]:before:text-muted-foreground [&:empty]:before:pointer-events-none',
          // Inline code styling inside editor
          '[&_.inline-code]:bg-muted [&_.inline-code]:text-primary [&_.inline-code]:px-1.5 [&_.inline-code]:py-0.5 [&_.inline-code]:rounded [&_.inline-code]:font-mono [&_.inline-code]:text-xs [&_.inline-code]:border [&_.inline-code]:border-border',
          // Code block styling inside editor
          '[&_.code-block]:bg-[#1e1e2e] [&_.code-block]:text-[#cdd6f4] [&_.code-block]:rounded-lg [&_.code-block]:p-4 [&_.code-block]:my-2 [&_.code-block]:font-mono [&_.code-block]:text-xs [&_.code-block]:overflow-x-auto [&_.code-block]:whitespace-pre-wrap [&_.code-block]:border [&_.code-block]:border-border'
        )}
      />
    </div>
  );
};

export default RichTextEditor;