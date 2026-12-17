import { FC, useEffect, useRef, useState, KeyboardEvent } from 'react';
import { ChatTemplate } from '../../types';
import { getAllTemplates } from '../../utils/ChatTemplates';

interface CommandPaletteProps {
  query: string;
  visible: boolean;
  onSelect: (template: ChatTemplate) => void;
  onClose: () => void;
}

const CommandPalette: FC<CommandPaletteProps> = ({ query, visible, onSelect, onClose }) => {
  const [templates, setTemplates] = useState<ChatTemplate[]>([]);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const all = getAllTemplates();
    const filtered = query
      ? all.filter((t) => t.command.includes(query) || t.label.includes(query))
      : all;
    setTemplates(filtered);
    setSelectedIndex(0);
  }, [query]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  const handleKeyDown = (e: KeyboardEvent) => {
    if (!visible) return;
    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault();
        setSelectedIndex((prev) => (prev < templates.length - 1 ? prev + 1 : 0));
        break;
      case 'ArrowUp':
        e.preventDefault();
        setSelectedIndex((prev) => (prev > 0 ? prev - 1 : templates.length - 1));
        break;
      case 'Enter':
      case 'Tab':
        if (templates[selectedIndex]) {
          e.preventDefault();
          e.stopPropagation();
          onSelect(templates[selectedIndex]);
        }
        break;
      case 'Escape':
        onClose();
        break;
    }
  };

  useEffect(() => {
    const el = listRef.current;
    if (!el) return;
    const selected = el.children[selectedIndex] as HTMLElement;
    if (selected) {
      selected.scrollIntoView({ block: 'nearest' });
    }
  }, [selectedIndex]);

  if (!visible || templates.length === 0) return null;

  return (
    <div
      className='absolute bottom-full left-0 mb-1 w-64 max-h-52 overflow-y-auto rounded-lg border! border-solid n-border-palette-neutral-border-weak n-bg-palette-neutral-bg-default shadow-lg z-50'
      ref={listRef}
      onKeyDown={handleKeyDown}
      tabIndex={-1}
    >
      {templates.map((template, index) => (
        <button
          key={template.id}
          type='button'
          onClick={() => onSelect(template)}
          className={`w-full text-left px-3 py-1.5 text-xs flex items-center gap-2 transition-colors ${
            index === selectedIndex
              ? 'n-bg-palette-primary-bg-weak n-text-palette-primary-text'
              : 'n-text-palette-neutral-text-default hover:n-bg-palette-neutral-bg-weak'
          }`}
        >
          <span className='font-mono text-[10px] px-1 py-0.5 rounded n-bg-palette-neutral-bg-strong n-text-palette-neutral-text-weak'>
            {template.command}
          </span>
          <span className='truncate'>{template.label}</span>
        </button>
      ))}
    </div>
  );
};

export default CommandPalette;