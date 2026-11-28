import React, { useState, useEffect } from 'react';
import {
  Search,
  Plus,
  Trash2,
  FolderPlus,
  RefreshCw,
  BookOpen,
  ScanText,
  AlertCircle,
  Download,
  MoreHorizontal,
  MessageSquare,
  FileText,
  ChevronDown,
  ChevronRight,
} from 'lucide-react';
import { DocumentRecord, CollectionRecord } from '../../types/index.ts';
import { Dropzone } from './Dropzone.tsx';
import { deleteDocument, saveCollection } from '../../services/storage.ts';
import { retryProcessDocument } from '../../services/docProcessor.ts';
import { useToast } from '../ui/Toast.tsx';
import { auth } from '../../lib/firebase.ts';
import { deleteCloudDocument, downloadDocumentFile } from '../../services/cloudSync.ts';
import { Button, IconButton } from '../ui/Button.tsx';
import { Input } from '../ui/Field.tsx';
import { Modal } from '../ui/Modal.tsx';
import { StatusBadge, BadgeStatus } from '../ui/Badge.tsx';
import { EmptyState } from '../ui/EmptyState.tsx';

interface DocumentLibraryProps {
  documents: DocumentRecord[];
  collections: CollectionRecord[];
  onRefresh: () => void;
  onOpenDocumentInWorkspace: (docId: string) => void;
  onAskQuestionInWorkspace?: (docId: string, question: string) => void;
  onOpenInReadingDesk?: (docId: string) => void;
  onDeleteDocument?: (docId: string) => void;
}

function getSuggestedQuestionsForDoc(doc: DocumentRecord): string[] {
  if (Array.isArray(doc.suggestedQuestions) && doc.suggestedQuestions.length > 0) {
    return doc.suggestedQuestions.filter((q) => q.trim().length > 0).slice(0, 2);
  }
  const cleanTitle = doc.name.replace(/\.pdf$/i, '').replace(/[_-]+/g, ' ').trim();
  const shortTitle = cleanTitle.length > 44 ? `${cleanTitle.slice(0, 41)}...` : cleanTitle;
  return [
    `What is the main argument in ${shortTitle}?`,
    `Which evidence or findings stand out in ${shortTitle}?`,
  ];
}

export const DocumentLibrary: React.FC<DocumentLibraryProps> = ({
  documents,
  collections,
  onRefresh,
  onOpenDocumentInWorkspace,
  onAskQuestionInWorkspace,
  onOpenInReadingDesk,
  onDeleteDocument,
}) => {
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedCollectionFilter, setSelectedCollectionFilter] = useState<string>('all');
  const [showUploadZone, setShowUploadZone] = useState<boolean>(true);
  const [showNewCollectionModal, setShowNewCollectionModal] = useState<boolean>(false);
  const [newCollectionName, setNewCollectionName] = useState<string>('');
  const [retryingDocId, setRetryingDocId] = useState<string | null>(null);
  const [retryError, setRetryError] = useState<string | null>(null);
  const [downloadingDocId, setDownloadingDocId] = useState<string | null>(null);
  const [docToDelete, setDocToDelete] = useState<DocumentRecord | null>(null);
  const [isDeleting, setIsDeleting] = useState<boolean>(false);
  const [openMenuDocId, setOpenMenuDocId] = useState<string | null>(null);
  const [expandedTechIds, setExpandedTechIds] = useState<Record<string, boolean>>({});
  const { showToast } = useToast();

  useEffect(() => {
    if (!openMenuDocId) return;
    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (!target.closest('[data-doc-menu]')) {
        setOpenMenuDocId(null);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpenMenuDocId(null);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [openMenuDocId]);

  const filteredDocs = documents.filter((doc) => {
    const matchesSearch = doc.name.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesCollection =
      selectedCollectionFilter === 'all' ||
      (selectedCollectionFilter === 'unassigned' && !doc.collectionId) ||
      doc.collectionId === selectedCollectionFilter;
    return matchesSearch && matchesCollection;
  });

  const collectionMap = new Map(collections.map((c) => [c.id, c.name]));

  const handleDownload = async (doc: DocumentRecord) => {
    setDownloadingDocId(doc.id);
    try {
      const ok = await downloadDocumentFile(doc.id, doc.name);
      if (ok) {
        showToast({ message: `Downloaded "${doc.name}"`, type: 'success' });
      } else {
        showToast({
          message: `Unable to download "${doc.name}". Please ensure you have access.`,
          type: 'error',
        });
      }
    } catch (err: any) {
      showToast({
        message: `Download failed: ${err.message || 'Unknown error'}`,
        type: 'error',
      });
    } finally {
      setDownloadingDocId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!docToDelete || isDeleting) return;
    setIsDeleting(true);
    const targetDoc = docToDelete;

    try {
      if (auth?.currentUser && !auth.currentUser.isAnonymous) {
        try {
          await deleteCloudDocument(targetDoc.id);
        } catch (cloudErr: any) {
          if (cloudErr.message?.toLowerCase().includes('offline')) {
            throw cloudErr;
          }
          if (!cloudErr.message?.toLowerCase().includes('not found') && !cloudErr.message?.includes('404')) {
            throw cloudErr;
          }
        }
      }

      await deleteDocument(targetDoc.id);
      onDeleteDocument?.(targetDoc.id);
      onRefresh();

      setDocToDelete(null);
      showToast({
        message: `"${targetDoc.name}" deleted successfully.`,
        type: 'success',
      });
    } catch (err: any) {
      console.error('Failed to delete document:', err);
      showToast({
        message: err.message || `Failed to delete "${targetDoc.name}".`,
        type: 'error',
      });
    } finally {
      setIsDeleting(false);
    }
  };

  const handleRetry = async (doc: DocumentRecord) => {
    if (retryingDocId === doc.id) return;
    setRetryingDocId(doc.id);
    setRetryError(null);
    showToast({ message: `Running OCR on "${doc.name}"...`, type: 'info' });
    try {
      await retryProcessDocument(doc.id, (_pct: number, _msg: string) => {});
      onRefresh();
      showToast({ message: `OCR completed successfully for "${doc.name}".`, type: 'success' });
    } catch (err: any) {
      const errorMsg = err.message || 'Unknown error';
      setRetryError(`Could not finish reading pages: ${errorMsg}`);
      showToast({ message: `OCR failed: ${errorMsg}`, type: 'error' });
    } finally {
      setRetryingDocId(null);
    }
  };

  const handleCreateCollection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCollectionName.trim()) return;

    const newCol: CollectionRecord = {
      id: `col_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      name: newCollectionName.trim(),
      createdAt: Date.now(),
    };
    await saveCollection(newCol);
    setNewCollectionName('');
    setShowNewCollectionModal(false);
    onRefresh();
    showToast({ message: `Collection "${newCol.name}" created`, type: 'success' });
  };

  const generateSummary = (doc: DocumentRecord): string => {
    if (doc.summary && doc.summary.trim().length > 30) {
      const sentences = doc.summary.match(/[^.!?]+[.!?]+/g);
      if (sentences && sentences.length >= 2) {
        return sentences.slice(0, 2).join(' ');
      }
      return doc.summary;
    }
    const clean = doc.name.replace(/\.pdf$/i, '').replace(/[-_]/g, ' ');
    return `${clean} — ${doc.pageCount ?? 0} ${doc.pageCount === 1 ? 'page' : 'pages'} prepared for questions.`;
  };

  const toggleTechDetails = (docId: string) => {
    setExpandedTechIds((prev) => ({ ...prev, [docId]: !prev[docId] }));
  };

  return (
    <section
      id="documents-section"
      tabIndex={-1}
      aria-labelledby="documents-page-heading"
      className="w-full text-[var(--text)] focus:outline-hidden space-y-6"
    >
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-[var(--border)]">
        <div>
          <p className="mono text-[11px] uppercase tracking-[0.08em] mb-1">
            Study Desk Intake · {documents.length} {documents.length === 1 ? 'reading' : 'readings'}
          </p>
          <h1
            id="documents-page-heading"
            className="font-display font-medium text-[var(--text)] leading-[1.15] tracking-[-0.015em]"
          >
            Documents
          </h1>
          <p className="text-sm text-[var(--text-muted)] mt-1">
            Add readings, research papers, or lecture notes.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setShowNewCollectionModal(true)}
            leftIcon={<FolderPlus size={14} className="text-[var(--accent-ink)]" />}
          >
            New Collection
          </Button>
          <Button
            variant={showUploadZone ? 'ghost' : 'primary'}
            size="sm"
            onClick={() => setShowUploadZone(!showUploadZone)}
            leftIcon={!showUploadZone ? <Plus size={14} /> : undefined}
          >
            {showUploadZone ? 'Hide uploader' : 'Add PDF'}
          </Button>
        </div>
      </div>

      {/* Study-desk Intake Area */}
      {showUploadZone && (
        <div>
          <Dropzone
            collectionId={selectedCollectionFilter === 'all' ? undefined : selectedCollectionFilter}
            onUploadSuccess={() => onRefresh()}
            onUploadError={() => onRefresh()}
          />
        </div>
      )}

      {/* Dismissible Error Banner */}
      {retryError && (
        <div
          role="alert"
          className="p-4 rounded-[8px] border border-[color-mix(in_srgb,var(--danger)_35%,transparent)] bg-[var(--danger-soft)] text-[var(--danger)] flex flex-wrap items-center justify-between gap-3 text-xs"
        >
          <div className="flex items-center gap-2 min-w-0">
            <AlertCircle size={16} className="shrink-0" aria-hidden="true" />
            <span className="font-medium break-words">{retryError}</span>
          </div>
          <Button variant="danger" size="sm" onClick={() => setRetryError(null)}>
            Dismiss
          </Button>
        </div>
      )}

      {/* Collection Tabs & Search Filter */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[var(--surface)] p-3 rounded-[8px] border border-[var(--border)]">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0">
          <Button
            variant={selectedCollectionFilter === 'all' ? 'secondary' : 'ghost'}
            size="sm"
            onClick={() => setSelectedCollectionFilter('all')}
            className={
              selectedCollectionFilter === 'all'
                ? 'border-[var(--accent)] text-[var(--accent-ink)] bg-[var(--accent-soft)]'
                : ''
            }
          >
            All Documents ({documents.length})
          </Button>

          {collections.map((col) => {
            const count = documents.filter((d) => d.collectionId === col.id).length;
            const isSelected = selectedCollectionFilter === col.id;
            return (
              <Button
                key={col.id}
                variant={isSelected ? 'secondary' : 'ghost'}
                size="sm"
                onClick={() => setSelectedCollectionFilter(col.id)}
                className={
                  isSelected
                    ? 'border-[var(--accent)] text-[var(--accent-ink)] bg-[var(--accent-soft)]'
                    : ''
                }
              >
                {col.name} ({count})
              </Button>
            );
          })}
        </div>

        <div className="w-full sm:w-64 shrink-0">
          <Input
            label="Search documents"
            hideLabel
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search documents..."
            leftIcon={<Search size={14} />}
          />
        </div>
      </div>

      {/* Document Rows / Cards */}
      {filteredDocs.length === 0 ? (
        <EmptyState
          eyebrow="No readings matched"
          icon={<BookOpen size={20} aria-hidden="true" />}
          title={searchQuery ? 'No documents match your filter' : 'No readings on the desk yet'}
          description={
            searchQuery
              ? `No documents matching "${searchQuery}". Clear the search box or switch collections.`
              : 'Drop a PDF into the study-desk intake area above to read pages and verify answers.'
          }
          action={
            searchQuery ? (
              <Button variant="secondary" size="sm" onClick={() => setSearchQuery('')}>
                Clear search
              </Button>
            ) : !showUploadZone ? (
              <Button variant="primary" size="sm" onClick={() => setShowUploadZone(true)}>
                Add PDF
              </Button>
            ) : undefined
          }
        />
      ) : (
        <ul className="space-y-3">
          {filteredDocs.map((doc) => {
            const isRetrying = retryingDocId === doc.id;
            const isProcessing = doc.status === 'Processing' || doc.status === 'Uploaded';
            const isFailed = doc.status === 'Failed';
            const isFlaggedScanned =
              doc.hasExtractableText === false ||
              /scanned|no extractable text/i.test(doc.statusMessage || '');
            const hasVeryLittleText =
              doc.pageCount > 0 &&
              ((typeof doc.extractedCharacters === 'number' && doc.extractedCharacters < 50) ||
                (typeof doc.avgCharactersPerPage === 'number' && doc.avgCharactersPerPage < 20));
            const needsOCR = !isProcessing && (isFlaggedScanned || hasVeryLittleText);

            const friendlyStatus: BadgeStatus = isProcessing
              ? 'Preparing for questions'
              : isFailed
              ? 'Needs attention'
              : needsOCR
              ? 'Scan / OCR'
              : 'Ready';

            const displayTitle = doc.name.replace(/\.pdf$/i, '').replace(/_/g, ' ');
            const sizeLabel = doc.size ? `${Math.round(doc.size / 1024)} KB` : 'PDF';
            const collectionName = doc.collectionId ? collectionMap.get(doc.collectionId) : undefined;
            const isMenuOpen = openMenuDocId === doc.id;
            const isReady = doc.status === 'Ready' && !isProcessing && !isFailed;
            const suggestedQuestions = isReady ? getSuggestedQuestionsForDoc(doc) : [];
            const showTech = Boolean(expandedTechIds[doc.id]);

            return (
              <li
                key={doc.id}
                data-testid={`doc-card-${doc.id}`}
                className="group rounded-[8px] border border-[var(--border)] hover:border-[var(--border-strong)] bg-[var(--surface)] p-4 sm:p-5 space-y-3.5 transition-colors"
              >
                {/* Top Row: File Marker + Title + Status + Actions */}
                <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    <div className="w-10 h-10 rounded-[6px] bg-[var(--surface-subtle)] border border-[var(--border)] text-[var(--accent-ink)] flex flex-col items-center justify-center shrink-0 mt-0.5">
                      <FileText size={16} aria-hidden="true" />
                    </div>

                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <StatusBadge status={friendlyStatus} size="sm" />
                        <span className="mono text-xs">
                          {doc.pageCount} {doc.pageCount === 1 ? 'page' : 'pages'} · {sizeLabel}
                        </span>
                        {collectionName && (
                          <span className="px-2 py-0.5 rounded-[4px] bg-[var(--surface-subtle)] border border-[var(--border)] text-[11px] font-medium text-[var(--text-muted)]">
                            {collectionName}
                          </span>
                        )}
                      </div>

                      <h2
                        className="font-display font-medium text-lg sm:text-xl text-[var(--text)] leading-snug break-words"
                        title={doc.name}
                      >
                        {displayTitle}
                      </h2>

                      <p className="text-xs sm:text-sm text-[var(--text-muted)] leading-relaxed max-w-[70ch]">
                        {generateSummary(doc)}
                      </p>
                    </div>
                  </div>

                  {/* Separated Action Controls (never nested) */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <Button
                      variant="primary"
                      size="sm"
                      data-testid={`open-desk-front-${doc.id}`}
                      onClick={() => {
                        if (onOpenInReadingDesk) {
                          onOpenInReadingDesk(doc.id);
                        } else {
                          onOpenDocumentInWorkspace(doc.id);
                        }
                      }}
                      leftIcon={<BookOpen size={14} />}
                    >
                      Open PDF
                    </Button>

                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => onOpenDocumentInWorkspace(doc.id)}
                      leftIcon={<MessageSquare size={14} />}
                    >
                      Ask
                    </Button>

                    {needsOCR && (
                      <Button
                        variant="secondary"
                        size="sm"
                        data-testid={`run-ocr-front-${doc.id}`}
                        disabled={isRetrying}
                        isLoading={isRetrying}
                        onClick={() => handleRetry(doc)}
                        leftIcon={!isRetrying ? <ScanText size={14} /> : undefined}
                      >
                        {isRetrying ? 'Running...' : 'Run OCR'}
                      </Button>
                    )}

                    <div className="flex items-center gap-1 relative" data-doc-menu>
                      <IconButton
                        variant="ghost"
                        size="sm"
                        aria-label={`More actions for ${doc.name}`}
                        aria-expanded={isMenuOpen}
                        aria-haspopup="menu"
                        onClick={() => setOpenMenuDocId(isMenuOpen ? null : doc.id)}
                      >
                        <MoreHorizontal size={15} />
                      </IconButton>

                      <IconButton
                        variant="danger"
                        size="sm"
                        data-testid={`delete-btn-front-${doc.id}`}
                        aria-label={`Delete ${doc.name}`}
                        onClick={() => {
                          setOpenMenuDocId(null);
                          setDocToDelete(doc);
                        }}
                      >
                        <Trash2 size={15} />
                      </IconButton>

                      {isMenuOpen && (
                        <div
                          role="menu"
                          style={{ boxShadow: 'var(--shadow-menu)' }}
                          className="absolute right-0 bottom-full mb-1.5 w-44 py-1.5 rounded-[8px] bg-[var(--surface)] border border-[var(--border-strong)] z-30"
                        >
                          <button
                            type="button"
                            role="menuitem"
                            disabled={downloadingDocId === doc.id}
                            onClick={() => {
                              setOpenMenuDocId(null);
                              handleDownload(doc);
                            }}
                            className="w-full min-h-[40px] flex items-center gap-2 px-3 py-2 text-left text-xs font-sans font-medium text-[var(--text)] hover:bg-[var(--surface-subtle)] transition-colors cursor-pointer disabled:opacity-50"
                          >
                            <Download size={14} />
                            <span>{downloadingDocId === doc.id ? 'Downloading...' : 'Download PDF'}</span>
                          </button>
                          <button
                            type="button"
                            role="menuitem"
                            disabled={isRetrying}
                            onClick={() => {
                              setOpenMenuDocId(null);
                              handleRetry(doc);
                            }}
                            className="w-full min-h-[40px] flex items-center gap-2 px-3 py-2 text-left text-xs font-sans font-medium text-[var(--text)] hover:bg-[var(--surface-subtle)] transition-colors cursor-pointer disabled:opacity-50"
                          >
                            <RefreshCw size={14} className={isRetrying ? 'animate-spin' : ''} />
                            <span>Re-index pages</span>
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Ready State: Up to 2 Document-Specific Suggested Questions */}
                {suggestedQuestions.length > 0 && (
                  <div className="pt-3 border-t border-[var(--border)] flex flex-wrap items-center gap-2">
                    <span className="mono text-[11px] uppercase tracking-[0.06em] mr-1">
                      Try asking:
                    </span>
                    {suggestedQuestions.map((question, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => {
                          if (onAskQuestionInWorkspace) {
                            onAskQuestionInWorkspace(doc.id, question);
                          } else {
                            onOpenDocumentInWorkspace(doc.id);
                          }
                        }}
                        className="min-h-[36px] px-3 py-1.5 rounded-[6px] border border-[var(--border)] bg-[var(--surface-subtle)] hover:border-[var(--accent)] text-xs font-sans text-[var(--text)] text-left transition-colors cursor-pointer"
                      >
                        {question}
                      </button>
                    ))}
                  </div>
                )}

                {/* Optional Technical Details Disclosure */}
                <div className="pt-1">
                  <button
                    type="button"
                    aria-expanded={showTech}
                    onClick={() => toggleTechDetails(doc.id)}
                    className="inline-flex items-center gap-1.5 text-xs font-sans font-medium text-[var(--text-muted)] hover:text-[var(--text)] bg-transparent border-0 p-1 cursor-pointer"
                  >
                    {showTech ? (
                      <ChevronDown size={14} aria-hidden="true" />
                    ) : (
                      <ChevronRight size={14} aria-hidden="true" />
                    )}
                    <span>Technical details</span>
                  </button>

                  {showTech && (
                    <dl className="mt-2 p-3 rounded-[6px] bg-[var(--surface-subtle)] border border-[var(--border)] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                      <div>
                        <dt className="mono text-[10px] uppercase">Filename</dt>
                        <dd className="font-mono text-[11px] text-[var(--text)] break-all mt-0.5">
                          {doc.name}
                        </dd>
                      </div>
                      <div>
                        <dt className="mono text-[10px] uppercase">Embedding model</dt>
                        <dd className="font-mono text-[11px] text-[var(--text)] mt-0.5">
                          {doc.modelUsed || 'gemini-embedding-2-preview'}
                        </dd>
                      </div>
                      <div>
                        <dt className="mono text-[10px] uppercase">Extracted text</dt>
                        <dd className="font-mono text-[11px] text-[var(--text)] mt-0.5">
                          {typeof doc.extractedCharacters === 'number'
                            ? `${doc.extractedCharacters.toLocaleString()} chars`
                            : 'Not recorded'}
                        </dd>
                      </div>
                      <div>
                        <dt className="mono text-[10px] uppercase">SHA-256</dt>
                        <dd className="font-mono text-[11px] text-[var(--text)] truncate mt-0.5" title={doc.fileHash || 'Local'}>
                          {doc.fileHash ? `${doc.fileHash.slice(0, 14)}…` : 'Local cache'}
                        </dd>
                      </div>
                    </dl>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {/* New Collection Modal */}
      <Modal
        isOpen={showNewCollectionModal}
        onClose={() => setShowNewCollectionModal(false)}
        title="Create Collection"
        description="Group related course readings or papers into a shared shelf."
        maxWidth="sm"
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setShowNewCollectionModal(false)}>
              Cancel
            </Button>
            <Button variant="primary" size="sm" type="submit" form="new-collection-form">
              Create
            </Button>
          </>
        }
      >
        <form id="new-collection-form" onSubmit={handleCreateCollection} className="space-y-3">
          <Input
            label="Collection name"
            type="text"
            value={newCollectionName}
            onChange={(e) => setNewCollectionName(e.target.value)}
            placeholder="e.g. Cognitive Psychology, Biology 201..."
            autoFocus
            required
          />
        </form>
      </Modal>

      {/* Delete Confirmation Modal */}
      <Modal
        isOpen={Boolean(docToDelete)}
        onClose={() => {
          if (!isDeleting) setDocToDelete(null);
        }}
        title="Delete Document"
        description="This removes the PDF and its indexed passages permanently."
        maxWidth="md"
        footer={
          <>
            <Button
              variant="secondary"
              size="sm"
              data-testid="cancel-delete-btn"
              onClick={() => setDocToDelete(null)}
              disabled={isDeleting}
            >
              Cancel
            </Button>
            <Button
              variant="danger"
              size="sm"
              data-testid="confirm-delete-btn"
              onClick={handleConfirmDelete}
              disabled={isDeleting}
              isLoading={isDeleting}
              leftIcon={!isDeleting ? <Trash2 size={14} /> : undefined}
            >
              {isDeleting ? 'Deleting...' : 'Delete Document'}
            </Button>
          </>
        }
      >
        {docToDelete && (
          <div className="space-y-2.5 text-sm leading-relaxed text-[var(--text)]">
            <p>
              Are you sure you want to permanently delete{' '}
              <strong className="font-semibold break-all">&ldquo;{docToDelete.name}&rdquo;</strong>?
            </p>
            <p className="text-xs text-[var(--text-muted)]">
              This removes the PDF file, extracted text passages, citations, and search entries from
              cloud and local storage. This action cannot be undone.
            </p>
          </div>
        )}
      </Modal>
    </section>
  );
};
