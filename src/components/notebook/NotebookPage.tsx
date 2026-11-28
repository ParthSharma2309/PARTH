import React, { useState, useEffect, useCallback } from 'react';
import {
  Bookmark,
  Trash2,
  Download,
  Printer,
  Search,
  Copy,
  Check,
  Edit3,
  Save,
  Tag,
  GripVertical,
  BookOpen,
} from 'lucide-react';
import { NotebookItem } from '../../types/index.ts';
import { getNotebookItems, deleteNotebookItem, saveNotebookItem } from '../../services/storage.ts';
import { SafeMarkdown } from '../ui/SafeMarkdown.tsx';
import { useToast } from '../ui/Toast.tsx';
import { Button, IconButton } from '../ui/Button.tsx';
import { Input, Textarea } from '../ui/Input.tsx';
import { Modal } from '../ui/Modal.tsx';

interface NotebookPageProps {
  onOpenCitation?: (docId: string, pageNumber: number) => void;
  onNavigateToWorkspace?: () => void;
}

function truncateAtWordBoundary(text: string, maxLen: number = 59): string {
  const normalized = text.replace(/\s+/g, ' ').trim();
  if (normalized.length <= maxLen) return normalized;
  const window = normalized.slice(0, maxLen + 1);
  const lastSpace = window.lastIndexOf(' ');
  const cutoff = lastSpace > Math.floor(maxLen * 0.4) ? lastSpace : maxLen;
  const trimmed = normalized.slice(0, cutoff).trimEnd().replace(/\.+$/, '');
  return `${trimmed}...`;
}

function cleanSourceName(name?: string): string {
  const cleaned = (name || 'Saved note')
    .replace(/\.pdf$/i, '')
    .replace(/_/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned || 'Saved note';
}

export const NotebookPage: React.FC<NotebookPageProps> = ({
  onOpenCitation,
  onNavigateToWorkspace,
}) => {
  const [items, setItems] = useState<NotebookItem[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTag, setSelectedTag] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [editingItem, setEditingItem] = useState<NotebookItem | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editAnswer, setEditAnswer] = useState('');
  const [editTagsInput, setEditTagsInput] = useState('');

  const [draggedIdx, setDraggedIdx] = useState<number | null>(null);
  const [expandedNotes, setExpandedNotes] = useState<Record<string, boolean>>({});

  const { showToast } = useToast();

  const loadItems = useCallback(async () => {
    try {
      const data = await getNotebookItems();
      setItems(data.sort((a: NotebookItem, b: NotebookItem) => b.createdAt - a.createdAt));
    } catch (err) {
      console.error('Failed to load notebook items:', err);
    }
  }, []);

  useEffect(() => {
    loadItems();
  }, [loadItems]);

  const handleDelete = async (item: NotebookItem) => {
    try {
      await deleteNotebookItem(item.id);
      setItems((prev) => prev.filter((i) => i.id !== item.id));

      showToast({
        message: 'Note removed',
        type: 'info',
        duration: 4000,
        undoAction: async () => {
          await saveNotebookItem(item);
          loadItems();
        },
      });
    } catch {
      showToast({ message: 'Failed to delete note', type: 'error' });
    }
  };

  const handleCopy = (id: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    showToast({ message: 'Copied note text', type: 'success' });
    setTimeout(() => setCopiedId(null), 1500);
  };

  const handleStartEdit = (item: NotebookItem) => {
    setEditingItem(item);
    setEditTitle(item.title || item.question);
    setEditAnswer(item.answer);
    setEditTagsInput((item.tags || []).join(', '));
  };

  const handleSaveEdit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!editingItem) return;

    const parsedTags = editTagsInput
      .split(',')
      .map((t) => t.trim())
      .filter((t) => t.length > 0);

    const updated: NotebookItem = {
      ...editingItem,
      title: editTitle.trim() || editingItem.question,
      answer: editAnswer.trim(),
      tags: parsedTags,
    };

    await saveNotebookItem(updated);
    setItems((prev) => prev.map((i) => (i.id === updated.id ? updated : i)));
    setEditingItem(null);
    showToast({ message: 'Note updated', type: 'success' });
  };

  const handleDragStart = (idx: number) => {
    setDraggedIdx(idx);
  };

  const handleDragOver = (e: React.DragEvent, targetIdx: number) => {
    e.preventDefault();
    if (draggedIdx === null || draggedIdx === targetIdx) return;
    const reordered = [...items];
    const draggedItem = reordered[draggedIdx];
    reordered.splice(draggedIdx, 1);
    reordered.splice(targetIdx, 0, draggedItem);
    setDraggedIdx(targetIdx);
    setItems(reordered);
  };

  const handleDragEnd = async () => {
    setDraggedIdx(null);
    for (const item of items) {
      await saveNotebookItem(item);
    }
  };

  const handleExportMarkdown = () => {
    if (items.length === 0) return;

    let md = `# DocuMind Notebook\n*Exported on ${new Date().toLocaleDateString()}*\n\n---\n\n`;

    items.forEach((item, idx) => {
      md += `## Note ${idx + 1}: ${item.title || item.question}\n\n`;
      if (item.documentName) {
        md += `**Source:** ${item.documentName}\n\n`;
      }
      md += `### Question\n> ${item.question}\n\n`;
      md += `### Answer\n${item.answer}\n\n`;

      if (item.tags && item.tags.length > 0) {
        md += `**Tags:** ${item.tags.join(', ')}\n\n`;
      }

      if (item.citations && item.citations.length > 0) {
        md += `### Citations\n`;
        item.citations.forEach((c) => {
          md += `- **[${c.marker}]** Page ${c.pageNumber}${
            c.quote ? `: *"${c.quote}"*` : ''
          } (${c.verified ? 'Verified' : 'Passage reference'})\n`;
        });
        md += '\n';
      }
      md += `---\n\n`;
    });

    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `DocuMind_Notebook_${new Date().toISOString().slice(0, 10)}.md`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);

    showToast({ message: 'Notebook exported as Markdown (.md)', type: 'success' });
  };

  const handleExportPDF = () => {
    window.print();
  };

  const allTags = Array.from(
    new Set(items.flatMap((i) => i.tags || []).filter(Boolean))
  );

  const filteredItems = items.filter((item) => {
    const matchesSearch =
      item.question.toLowerCase().includes(searchQuery.toLowerCase()) ||
      item.answer.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (item.title && item.title.toLowerCase().includes(searchQuery.toLowerCase())) ||
      (item.documentName && item.documentName.toLowerCase().includes(searchQuery.toLowerCase()));

    const matchesTag = !selectedTag || (item.tags && item.tags.includes(selectedTag));
    return matchesSearch && matchesTag;
  });

  return (
    <div className="w-full text-[var(--text)]">
      {/* Header */}
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8 pb-5 border-b border-[var(--border)]">
        <div>
          <h1 className="font-display font-semibold text-[var(--text)] leading-[1.2] tracking-[-0.01em]">
            Your notebook
          </h1>
          <p className="text-sm text-[var(--text-muted)] mt-1">
            Saved answers, quoted excerpts, and page links from your readings.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Button
            variant="secondary"
            size="sm"
            onClick={handleExportMarkdown}
            disabled={items.length === 0}
            leftIcon={<Download size={14} className="text-[var(--accent)]" />}
          >
            Export Markdown
          </Button>
          <Button
            variant="primary"
            size="sm"
            onClick={handleExportPDF}
            disabled={items.length === 0}
            leftIcon={<Printer size={14} />}
          >
            Print / PDF
          </Button>
        </div>
      </header>

      {/* Search Bar & Tag Filters */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-8 bg-[var(--surface)] p-3 rounded-[8px] border border-[var(--border)]">
        <div className="w-full sm:w-80 shrink-0">
          <Input
            label="Search saved notes"
            hideLabel
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search pinned notes and citations..."
            leftIcon={<Search size={14} />}
          />
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0">
          <Button
            variant={selectedTag === null ? 'secondary' : 'ghost'}
            size="sm"
            onClick={() => setSelectedTag(null)}
            className={
              selectedTag === null
                ? 'border-[var(--accent)] text-[var(--accent-ink)] bg-[var(--accent-soft)]'
                : ''
            }
          >
            All Notes ({items.length})
          </Button>

          {allTags.map((tag) => (
            <Button
              key={tag}
              variant={selectedTag === tag ? 'secondary' : 'ghost'}
              size="sm"
              onClick={() => setSelectedTag(tag === selectedTag ? null : tag)}
              leftIcon={<Tag size={12} />}
              className={
                selectedTag === tag
                  ? 'border-[var(--accent)] text-[var(--accent-ink)] bg-[var(--accent-soft)]'
                  : ''
              }
            >
              {tag}
            </Button>
          ))}
        </div>
      </div>

      {/* Notes Grid */}
      {filteredItems.length === 0 ? (
        <div className="text-center py-14 bg-[var(--surface)] border border-[var(--border)] rounded-[8px] p-8">
          <div className="w-12 h-12 rounded-[8px] bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center mx-auto mb-3">
            <Bookmark size={22} aria-hidden="true" />
          </div>
          <h2 className="text-lg font-semibold text-[var(--text)]">No saved notes yet</h2>
          <p className="text-sm text-[var(--text-muted)] mt-1 max-w-sm mx-auto">
            {searchQuery || selectedTag
              ? 'No notes match your search or tag filter.'
              : 'Save helpful answers in the Workspace to build your study notebook.'}
          </p>
          {onNavigateToWorkspace && (
            <div className="mt-4">
              <Button variant="primary" size="sm" onClick={onNavigateToWorkspace}>
                Go to Workspace
              </Button>
            </div>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredItems.map((item, idx) => {
            const isExpanded = Boolean(expandedNotes[item.id]);
            const isLong = item.answer.length > 220 || item.answer.split('\n').length > 5;

            return (
              <article
                key={item.id}
                draggable
                onDragStart={() => handleDragStart(idx)}
                onDragOver={(e) => handleDragOver(e, idx)}
                onDragEnd={handleDragEnd}
                className="group rounded-[8px] border border-[var(--border)] hover:border-[var(--border-strong)] bg-[var(--surface)] p-5 flex flex-col justify-between gap-3 transition-colors"
              >
                <div>
                  {/* Header Row */}
                  <div className="flex items-center justify-between gap-2 mb-2.5 pb-2 border-b border-[var(--border)]">
                    <div className="flex items-center gap-1.5 min-w-0 text-[var(--text-muted)]">
                      <GripVertical size={14} className="shrink-0 cursor-grab" aria-hidden="true" />
                      <span
                        className="text-xs font-medium truncate"
                        title={item.documentName || 'Saved note'}
                      >
                        {cleanSourceName(item.documentName)}
                      </span>
                    </div>

                    <div className="flex items-center gap-0.5 shrink-0">
                      <IconButton
                        variant="ghost"
                        size="sm"
                        aria-label="Edit note and tags"
                        tooltip="Edit note & tags"
                        onClick={() => handleStartEdit(item)}
                      >
                        <Edit3 size={14} />
                      </IconButton>

                      <IconButton
                        variant="ghost"
                        size="sm"
                        aria-label="Copy note text"
                        tooltip="Copy text"
                        onClick={() => handleCopy(item.id, `${item.question}\n\n${item.answer}`)}
                      >
                        {copiedId === item.id ? (
                          <Check size={14} className="text-[var(--success)]" />
                        ) : (
                          <Copy size={14} />
                        )}
                      </IconButton>

                      <IconButton
                        variant="danger"
                        size="sm"
                        aria-label="Delete note"
                        tooltip="Delete note"
                        onClick={() => handleDelete(item)}
                      >
                        <Trash2 size={14} />
                      </IconButton>
                    </div>
                  </div>

                  {/* Note Title */}
                  <h2
                    className="font-display font-semibold text-base text-[var(--text)] mb-2 leading-snug"
                    title={item.title || item.question}
                  >
                    {truncateAtWordBoundary(item.title || item.question, 59)}
                  </h2>

                  {/* Answer Excerpt */}
                  <div className="mb-3">
                    <div
                      className={`nb-note-body text-xs leading-relaxed text-[var(--text)] ${
                        !isExpanded ? 'line-clamp-6' : ''
                      }`}
                    >
                      <SafeMarkdown
                        content={item.answer}
                        citations={item.citations}
                        onCitationClick={(marker) => {
                          const found = item.citations?.find((c) => c.marker === marker);
                          const docId = found?.documentId || item.documentId;
                          if (docId && onOpenCitation) {
                            onOpenCitation(docId, found?.pageNumber || 1);
                          }
                        }}
                      />
                    </div>
                    {isLong && (
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedNotes((prev) => ({
                            ...prev,
                            [item.id]: !prev[item.id],
                          }))
                        }
                        className="mt-1.5 text-xs font-semibold text-[var(--accent-ink)] hover:underline cursor-pointer"
                      >
                        {isExpanded ? 'Show less' : 'Show more'}
                      </button>
                    )}
                  </div>
                </div>

                <div className="space-y-2 pt-2 border-t border-[var(--border)]">
                  {!/\[(\d+(?:\s*,\s*\d+)*)\]/.test(item.answer) &&
                    item.citations &&
                    item.citations.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {item.citations.slice(0, 3).map((c, cIdx) => (
                          <button
                            key={cIdx}
                            type="button"
                            onClick={() => {
                              const docId = c.documentId || item.documentId;
                              if (docId && onOpenCitation) {
                                onOpenCitation(docId, c.pageNumber);
                              }
                            }}
                            className="cit-chip !w-auto !gap-1 !px-2 !m-0"
                            title={`Page ${c.pageNumber} in ${c.documentName}`}
                          >
                            <BookOpen size={10} aria-hidden="true" />
                            <span>[{c.marker}] p.{c.pageNumber}</span>
                          </button>
                        ))}
                      </div>
                    )}

                  {item.tags && item.tags.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {item.tags.map((t, tIdx) => (
                        <span
                          key={tIdx}
                          className="px-2 py-0.5 rounded-[4px] font-mono text-[11px] font-medium bg-[var(--surface-subtle)] text-[var(--text-muted)] border border-[var(--border)]"
                        >
                          #{t}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Note Edit Modal */}
      <Modal
        isOpen={Boolean(editingItem)}
        onClose={() => setEditingItem(null)}
        title="Edit Saved Note"
        maxWidth="lg"
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setEditingItem(null)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              type="submit"
              form="edit-note-form"
              leftIcon={<Save size={14} />}
            >
              Save Note
            </Button>
          </>
        }
      >
        <form id="edit-note-form" onSubmit={handleSaveEdit} className="space-y-4">
          <Input
            label="Title / Question"
            type="text"
            value={editTitle}
            onChange={(e) => setEditTitle(e.target.value)}
          />
          <Textarea
            label="Answer"
            rows={5}
            value={editAnswer}
            onChange={(e) => setEditAnswer(e.target.value)}
          />
          <Input
            label="Tags (comma-separated)"
            type="text"
            value={editTagsInput}
            onChange={(e) => setEditTagsInput(e.target.value)}
            placeholder="e.g. Biology, Methodology, Exam Review"
          />
        </form>
      </Modal>
    </div>
  );
};
