import React, { useState, useRef, useEffect } from 'react';
import {
  Layers,
  FolderOpen,
  FileCheck2,
  ChevronDown,
  Check,
  FileText,
} from 'lucide-react';
import {
  DocumentRecord,
  CollectionRecord,
  RetrievalScope,
} from '../../types/index.ts';

export interface ScopeSelectorProps {
  documents: DocumentRecord[];
  collections?: CollectionRecord[];
  scope: RetrievalScope;
  onChangeScope: (scope: RetrievalScope) => void;
}

function cleanDocumentName(name: string): string {
  return name.replace(/\.pdf$/i, '').replace(/_/g, ' ').replace(/\s+/g, ' ').trim() || name;
}

export const ScopeSelector: React.FC<ScopeSelectorProps> = ({
  documents,
  collections = [],
  scope,
  onChangeScope,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  const readyDocs = documents.filter((d) => d.status === 'Ready');

  useEffect(() => {
    if (!isOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  const getSelectedDocIds = (): string[] => {
    if (scope.type === 'selected') {
      return scope.documentIds;
    }
    return [];
  };

  const selectedIds = getSelectedDocIds();

  const toggleDocSelection = (docId: string) => {
    const exists = selectedIds.includes(docId);
    const nextIds = exists
      ? selectedIds.filter((id) => id !== docId)
      : [...selectedIds, docId];

    if (readyDocs.length > 0 && nextIds.length === readyDocs.length) {
      onChangeScope({ type: 'all' });
    } else if (nextIds.length === 0) {
      onChangeScope({ type: 'all' });
    } else {
      onChangeScope({ type: 'selected', documentIds: nextIds });
    }
  };

  const getScopeHeaderLabel = () => {
    if (scope.type === 'all') return 'Complete folio';
    if (scope.type === 'collection') return 'Collection shelf';
    return 'Specific documents';
  };

  const getScopeSummaryText = () => {
    if (scope.type === 'all') {
      return `All documents (${readyDocs.length})`;
    }
    if (scope.type === 'collection') {
      const col = collections.find((c) => c.id === scope.collectionId);
      const count = readyDocs.filter((d) => d.collectionId === scope.collectionId).length;
      return col ? `${col.name} (${count})` : `Collection (${count})`;
    }
    return `${scope.documentIds.length} selected`;
  };

  return (
    <div className="relative" ref={dropdownRef}>
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        aria-expanded={isOpen}
        aria-haspopup="listbox"
        className="inline-flex items-center gap-2 min-h-[40px] px-3 py-1.5 rounded-[6px] text-xs font-sans bg-[var(--surface-subtle)] hover:bg-[var(--surface)] text-[var(--text)] border border-[var(--border-strong)] transition-colors cursor-pointer whitespace-nowrap"
      >
        {scope.type === 'all' ? (
          <Layers className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" aria-hidden="true" />
        ) : scope.type === 'collection' ? (
          <FolderOpen className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" aria-hidden="true" />
        ) : (
          <FileCheck2 className="w-3.5 h-3.5 text-[var(--success)] shrink-0" aria-hidden="true" />
        )}
        <span className="flex items-center gap-1.5 text-left min-w-0">
          <span className="font-semibold text-[var(--text)]">{getScopeHeaderLabel()}</span>
          <span className="text-[var(--text-muted)] font-medium truncate max-w-[160px] sm:max-w-[200px]">
            {getScopeSummaryText()}
          </span>
        </span>
        <ChevronDown
          className={`w-3.5 h-3.5 text-[var(--text-muted)] transition-transform ${
            isOpen ? 'rotate-180' : ''
          }`}
          aria-hidden="true"
        />
      </button>

      {isOpen && (
        <div
          style={{ boxShadow: 'var(--shadow-menu)' }}
          className="absolute right-0 mt-2 w-80 max-w-[calc(100vw-24px)] rounded-[8px] bg-[var(--surface)] border border-[var(--border-strong)] p-3 z-50 text-xs font-sans text-[var(--text)] space-y-3"
        >
          {/* Complete Folio Option */}
          <div>
            <button
              type="button"
              onClick={() => {
                onChangeScope({ type: 'all' });
                setIsOpen(false);
              }}
              className={`w-full min-h-[40px] flex items-center justify-between px-3 py-2 rounded-[6px] border transition-colors cursor-pointer ${
                scope.type === 'all'
                  ? 'bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--accent-ink)] font-semibold'
                  : 'bg-[var(--surface-subtle)] border-[var(--border)] text-[var(--text)] hover:border-[var(--border-strong)]'
              }`}
            >
              <div className="flex items-center gap-2">
                <Layers className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Complete folio</span>
              </div>
              <span className="text-[11px] font-mono tabular-nums">
                All documents ({readyDocs.length})
              </span>
            </button>
          </div>

          {/* Collection Shelves */}
          {collections.length > 0 && (
            <div className="space-y-1.5 pt-2 border-t border-[var(--border)]">
              <div className="text-[11px] font-semibold text-[var(--text-muted)] px-1">
                Collection shelves
              </div>
              <div className="space-y-1 max-h-32 overflow-y-auto">
                {collections.map((col) => {
                  const colDocs = readyDocs.filter((d) => d.collectionId === col.id);
                  const isSelected =
                    scope.type === 'collection' && scope.collectionId === col.id;
                  return (
                    <button
                      key={col.id}
                      type="button"
                      onClick={() => {
                        onChangeScope({ type: 'collection', collectionId: col.id });
                        setIsOpen(false);
                      }}
                      className={`w-full min-h-[40px] flex items-center justify-between px-2.5 py-1.5 rounded-[6px] text-left transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-[var(--accent-soft)] text-[var(--accent-ink)] font-semibold border border-[var(--accent)]'
                          : 'hover:bg-[var(--surface-subtle)] text-[var(--text)] border border-transparent'
                      }`}
                    >
                      <div className="flex items-center gap-2 truncate">
                        <FolderOpen className="w-3.5 h-3.5 shrink-0 text-[var(--accent-ink)]" aria-hidden="true" />
                        <span className="truncate">{col.name}</span>
                      </div>
                      <span className="text-[11px] font-mono text-[var(--text-muted)] shrink-0 ml-2 tabular-nums">
                        {colDocs.length}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Specific Documents */}
          <div className="space-y-1.5 pt-2 border-t border-[var(--border)]">
            <div className="flex items-center justify-between px-1">
              <span className="text-[11px] font-semibold text-[var(--text-muted)]">
                Specific documents
              </span>
              <span className="text-[11px] font-mono text-[var(--text-muted)] tabular-nums">
                {selectedIds.length}/{readyDocs.length} active
              </span>
            </div>

            {readyDocs.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)] py-2 px-1">
                No prepared documents available yet.
              </p>
            ) : (
              <div className="max-h-48 overflow-y-auto space-y-1 pr-0.5">
                {readyDocs.map((doc) => {
                  const isChecked = selectedIds.includes(doc.id);
                  return (
                    <button
                      key={doc.id}
                      type="button"
                      onClick={() => toggleDocSelection(doc.id)}
                      title={doc.name}
                      className={`w-full min-h-[40px] flex items-center justify-between gap-2 px-2.5 py-2 rounded-[6px] text-left transition-colors cursor-pointer ${
                        isChecked
                          ? 'bg-[var(--accent-soft)] text-[var(--text)] font-semibold border border-[var(--accent)]'
                          : 'hover:bg-[var(--surface-subtle)] text-[var(--text-muted)] border border-transparent'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <div
                          className={`w-4 h-4 rounded-[4px] flex items-center justify-center shrink-0 border transition-colors ${
                            isChecked
                              ? 'bg-[var(--accent)] border-[var(--accent)] text-[var(--on-accent)]'
                              : 'border-[var(--border-strong)] bg-[var(--surface)]'
                          }`}
                        >
                          {isChecked && <Check className="w-3 h-3" aria-hidden="true" />}
                        </div>
                        <FileText className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" aria-hidden="true" />
                        <span aria-hidden="true" className="truncate">{cleanDocumentName(doc.name)}</span>
                        <span className="sr-only">{doc.name}</span>
                      </div>
                      <span className="text-[11px] font-mono text-[var(--text-muted)] shrink-0 tabular-nums">
                        {doc.pageCount || 1}p
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
