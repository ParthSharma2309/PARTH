import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  Search,
  MessageSquare,
  FolderOpen,
  BarChart3,
  BookMarked,
  Settings,
  Upload,
  Sun,
  Moon,
  FileText,
  CornerDownLeft,
} from 'lucide-react';
import { NavTab } from './Navbar.tsx';
import { DocumentRecord } from '../../types/index.ts';
import { getDocuments, getSettings, saveSettings } from '../../services/storage.ts';

interface CommandItem {
  id: string;
  label: string;
  category: 'Navigation' | 'Actions' | 'Documents';
  icon: React.ReactNode;
  shortcut?: string;
  onSelect: () => void;
}

export interface CommandPaletteProps {
  isOpen: boolean;
  onClose: () => void;
  onNavigate?: (tab: NavTab) => void;
  onSelectTab?: (tab: NavTab) => void;
  onTriggerUpload?: () => void;
  documents?: DocumentRecord[];
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  isOpen,
  onClose,
  onNavigate,
  onSelectTab,
  onTriggerUpload,
  documents: propDocs,
}) => {
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [loadedDocs, setLoadedDocs] = useState<DocumentRecord[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const wasOpenRef = useRef(false);

  const navigateTo = (tab: NavTab) => {
    onNavigate?.(tab);
    onSelectTab?.(tab);
  };

  useEffect(() => {
    if (isOpen && !wasOpenRef.current) {
      previousFocusRef.current = document.activeElement as HTMLElement | null;
      wasOpenRef.current = true;
      setQuery('');
      setSelectedIndex(0);
      if (!propDocs) {
        getDocuments()
          .then(setLoadedDocs)
          .catch(() => {});
      }
      requestAnimationFrame(() => {
        inputRef.current?.focus();
      });
    } else if (!isOpen && wasOpenRef.current) {
      wasOpenRef.current = false;
      const prev = previousFocusRef.current;
      previousFocusRef.current = null;
      if (prev && prev.isConnected) {
        requestAnimationFrame(() => prev.focus());
      }
    }
  }, [isOpen, propDocs]);

  const docs = propDocs || loadedDocs;

  const isDark =
    typeof document !== 'undefined' &&
    (document.documentElement.getAttribute('data-theme') === 'dark' ||
      document.documentElement.classList.contains('dark'));

  const handleToggleTheme = async () => {
    const root = document.documentElement;
    const next: 'light' | 'dark' = isDark ? 'light' : 'dark';
    if (next === 'dark') {
      root.classList.add('dark');
      root.classList.remove('light');
      root.setAttribute('data-theme', 'dark');
    } else {
      root.classList.add('light');
      root.classList.remove('dark');
      root.setAttribute('data-theme', 'light');
    }

    try {
      const current = await getSettings();
      await saveSettings({ ...current, darkMode: next });
    } catch {
      // Ignore storage error
    }
  };

  const commands: CommandItem[] = useMemo(() => {
    const items: CommandItem[] = [
      {
        id: 'nav-workspace',
        label: 'Go to Workspace',
        category: 'Navigation',
        icon: <MessageSquare size={16} strokeWidth={1.6} />,
        shortcut: 'G W',
        onSelect: () => {
          navigateTo('workspace');
          onClose();
        },
      },
      {
        id: 'nav-documents',
        label: 'Go to Documents',
        category: 'Navigation',
        icon: <FolderOpen size={16} strokeWidth={1.6} />,
        shortcut: 'G D',
        onSelect: () => {
          navigateTo('documents');
          onClose();
        },
      },
      {
        id: 'nav-dashboard',
        label: 'Go to Dashboard',
        category: 'Navigation',
        icon: <BarChart3 size={16} strokeWidth={1.6} />,
        onSelect: () => {
          navigateTo('dashboard');
          onClose();
        },
      },
      {
        id: 'nav-notebook',
        label: 'Go to Notebook',
        category: 'Navigation',
        icon: <BookMarked size={16} strokeWidth={1.6} />,
        onSelect: () => {
          navigateTo('notebook');
          onClose();
        },
      },
      {
        id: 'nav-evaluation',
        label: 'Go to Evaluation',
        category: 'Navigation',
        icon: <BarChart3 size={16} strokeWidth={1.6} />,
        onSelect: () => {
          navigateTo('evaluation');
          onClose();
        },
      },
      {
        id: 'nav-settings',
        label: 'Go to Settings',
        category: 'Navigation',
        icon: <Settings size={16} strokeWidth={1.6} />,
        onSelect: () => {
          navigateTo('settings');
          onClose();
        },
      },
      {
        id: 'nav-landing',
        label: 'View Welcome page',
        category: 'Navigation',
        icon: <FileText size={16} strokeWidth={1.6} />,
        onSelect: () => {
          navigateTo('landing');
          onClose();
        },
      },
      {
        id: 'act-upload',
        label: 'Upload a PDF document',
        category: 'Actions',
        icon: <Upload size={16} strokeWidth={1.6} />,
        onSelect: () => {
          if (onTriggerUpload) {
            onTriggerUpload();
          } else {
            navigateTo('documents');
          }
          onClose();
        },
      },
      {
        id: 'act-theme',
        label: `Switch to ${isDark ? 'light' : 'dark'} appearance`,
        category: 'Actions',
        icon: isDark ? (
          <Sun size={16} strokeWidth={1.6} />
        ) : (
          <Moon size={16} strokeWidth={1.6} />
        ),
        onSelect: () => {
          void handleToggleTheme();
          onClose();
        },
      },
    ];

    docs.forEach((doc) => {
      items.push({
        id: `doc-${doc.id}`,
        label: `Document: ${doc.name}`,
        category: 'Documents',
        icon: <FileText size={16} strokeWidth={1.6} />,
        shortcut: `${doc.pageCount || 1}p`,
        onSelect: () => {
          navigateTo('documents');
          onClose();
        },
      });
    });

    return items;
  }, [docs, isDark, onClose, onTriggerUpload]);

  const filteredCommands = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return commands;
    return commands.filter(
      (cmd) =>
        cmd.label.toLowerCase().includes(q) ||
        cmd.category.toLowerCase().includes(q)
    );
  }, [commands, query]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedIndex((prev) =>
          filteredCommands.length > 0 ? (prev + 1) % filteredCommands.length : 0
        );
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedIndex((prev) =>
          filteredCommands.length > 0
            ? (prev - 1 + filteredCommands.length) % filteredCommands.length
            : 0
        );
      } else if (e.key === 'Enter' && filteredCommands[selectedIndex]) {
        e.preventDefault();
        filteredCommands[selectedIndex].onSelect();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, filteredCommands, selectedIndex, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[12vh] px-3 sm:px-4 bg-black/55"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Search and actions"
        style={{ boxShadow: 'var(--shadow-dialog)' }}
        className="w-full max-w-xl bg-[var(--surface)] border border-[var(--border-strong)] rounded-[10px] overflow-hidden text-[var(--text)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 px-4 py-3 border-b border-[var(--border)] bg-[var(--surface-subtle)]">
          <Search size={16} strokeWidth={1.6} className="text-[var(--text-muted)] shrink-0" aria-hidden="true" />
          <label htmlFor="command-palette-input" className="sr-only">
            Search commands and documents
          </label>
          <input
            id="command-palette-input"
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to a page, action, or PDF..."
            className="w-full min-h-[36px] bg-transparent text-sm font-sans text-[var(--text)] placeholder:text-[var(--text-muted)] focus:outline-hidden"
          />
          <kbd className="px-2 py-0.5 text-[10px] font-mono bg-[var(--surface)] text-[var(--text-muted)] rounded-[4px] border border-[var(--border-strong)] shrink-0">
            ESC
          </kbd>
        </div>

        <div className="max-h-80 overflow-y-auto p-2 space-y-1">
          {filteredCommands.length === 0 ? (
            <div className="py-10 text-center text-xs text-[var(--text-muted)] font-sans">
              No matching pages or documents for &ldquo;{query}&rdquo;.
            </div>
          ) : (
            filteredCommands.map((cmd, idx) => {
              const isSelected = idx === selectedIndex;
              return (
                <button
                  key={cmd.id}
                  type="button"
                  onMouseEnter={() => setSelectedIndex(idx)}
                  onClick={cmd.onSelect}
                  className={`w-full flex items-center justify-between min-h-[42px] px-3.5 py-2 rounded-[6px] text-left text-xs font-sans transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-[var(--accent)] text-[var(--on-accent)] font-semibold'
                      : 'text-[var(--text)] hover:bg-[var(--surface-subtle)]'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className={isSelected ? 'text-[var(--on-accent)]' : 'text-[var(--text-muted)]'} aria-hidden="true">
                      {cmd.icon}
                    </span>
                    <span className="truncate">{cmd.label}</span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0 ml-2">
                    <span
                      className={`text-[10px] font-mono px-2 py-0.5 rounded-[4px] ${
                        isSelected
                          ? 'bg-black/15 text-[var(--on-accent)]'
                          : 'bg-[var(--surface-subtle)] text-[var(--text-muted)]'
                      }`}
                    >
                      {cmd.shortcut || cmd.category}
                    </span>
                    {isSelected && <CornerDownLeft size={12} aria-hidden="true" />}
                  </div>
                </button>
              );
            })
          )}
        </div>

        <div className="px-4 py-2.5 bg-[var(--surface-subtle)] border-t border-[var(--border)] flex items-center justify-between text-[11px] font-mono text-[var(--text-muted)]">
          <div className="flex items-center gap-3">
            <span>↑↓ Navigate</span>
            <span>↵ Select</span>
            <span>ESC Close</span>
          </div>
          <span>Search & actions</span>
        </div>
      </div>
    </div>
  );
};
