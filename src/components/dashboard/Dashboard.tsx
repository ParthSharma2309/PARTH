import React, { useEffect, useState } from 'react';
import {
  FileText,
  ArrowRight,
  BookOpen,
  MessageSquare,
  Bookmark,
  AlertTriangle,
  Clock,
} from 'lucide-react';
import {
  DocumentRecord,
  ConversationRecord,
  NotebookItem,
  MessageRecord,
} from '../../types/index.ts';
import { getAllNotebookItems, getAllMessages } from '../../services/storage.ts';
import { Button } from '../ui/Button.tsx';
import { StatusBadge, BadgeStatus } from '../ui/Badge.tsx';
import { EmptyState } from '../ui/EmptyState.tsx';

interface DashboardProps {
  documents: DocumentRecord[];
  conversations: ConversationRecord[];
  onNavigate: (tab: 'workspace' | 'documents' | 'notebook' | 'evaluation' | 'settings') => void;
  onOpenDocument: (docId: string) => void;
  onOpenInReadingDesk?: (docId: string) => void;
  onRefresh: () => void;
}

const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function formatShortDate(timestamp: number): string {
  const d = new Date(timestamp);
  return `${d.getDate()} ${SHORT_MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

function getFriendlyDocStatus(doc: DocumentRecord): BadgeStatus {
  if (doc.status === 'Processing' || doc.status === 'Uploaded') return 'Preparing for questions';
  if (doc.status === 'Failed') return 'Needs attention';
  if (doc.hasExtractableText === false) return 'Scan / OCR';
  return 'Ready';
}

function cleanDocName(name: string): string {
  return name.replace(/\.pdf$/i, '').replace(/_/g, ' ').replace(/\s+/g, ' ').trim() || name;
}

export const Dashboard: React.FC<DashboardProps> = ({
  documents,
  conversations,
  onNavigate,
  onOpenDocument,
  onOpenInReadingDesk,
}) => {
  const [recentNote, setRecentNote] = useState<NotebookItem | null>(null);
  const [noteCount, setNoteCount] = useState<number>(0);
  const [lastQuestion, setLastQuestion] = useState<MessageRecord | null>(null);

  useEffect(() => {
    let mounted = true;
    Promise.all([
      getAllNotebookItems().catch(() => [] as NotebookItem[]),
      getAllMessages().catch(() => [] as MessageRecord[]),
    ]).then(([notes, msgs]) => {
      if (!mounted) return;
      const sortedNotes = [...notes].sort((a, b) => b.createdAt - a.createdAt);
      setNoteCount(sortedNotes.length);
      setRecentNote(sortedNotes[0] || null);

      const userQuestions = msgs
        .filter((m) => m.role === 'user' && m.content.trim().length > 0)
        .sort((a, b) => b.createdAt - a.createdAt);
      setLastQuestion(userQuestions[0] || null);
    });
    return () => {
      mounted = false;
    };
  }, [documents.length, conversations.length]);

  const sortedDocs = [...documents].sort((a, b) => b.uploadedAt - a.uploadedAt);
  const recentDoc = sortedDocs[0] || null;
  const recentConv = conversations[0] || null;
  const unfinishedDocs = sortedDocs.filter(
    (d) => d.status === 'Processing' || d.status === 'Uploaded' || d.status === 'Failed'
  );

  return (
    <div className="w-full text-[var(--text)] space-y-8">
      {/* Header + Compact Single-Line Metadata */}
      <div className="pb-5 border-b border-[var(--border)] flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="mono text-[11px] uppercase tracking-[0.08em] mb-1">
            {documents.length} {documents.length === 1 ? 'reading' : 'readings'} ·{' '}
            {conversations.length} {conversations.length === 1 ? 'thread' : 'threads'} ·{' '}
            {noteCount} {noteCount === 1 ? 'saved note' : 'saved notes'}
          </p>
          <h1 className="font-display font-medium text-[var(--text)] leading-[1.15] tracking-[-0.015em]">
            Study desk
          </h1>
          <p className="text-sm text-[var(--text-muted)] mt-1">
            Pick up where you left off across readings, questions, and saved notes.
          </p>
        </div>

        {documents.length > 0 && (
          <div className="flex flex-wrap items-center gap-2.5">
            <Button
              variant="primary"
              size="sm"
              onClick={() => onNavigate('workspace')}
              rightIcon={<ArrowRight size={14} />}
            >
              Open workspace
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => onNavigate('documents')}
              leftIcon={<FileText size={14} className="text-[var(--accent-ink)]" />}
            >
              Documents
            </Button>
          </div>
        )}
      </div>

      {documents.length === 0 ? (
        <EmptyState
          eyebrow="First step"
          icon={<BookOpen size={20} aria-hidden="true" />}
          title="Start with a class reading"
          description="Upload a PDF to ask questions and check every answer against the original page."
          action={
            <Button
              variant="primary"
              size="md"
              onClick={() => onNavigate('documents')}
              rightIcon={<ArrowRight size={15} />}
            >
              Choose a PDF
            </Button>
          }
          className="max-w-[640px]"
        />
      ) : (
        <div className="space-y-8">
          {/* Unfinished Processing Notice (when any PDF is still preparing or failed) */}
          {unfinishedDocs.length > 0 && (
            <section
              aria-label="Unfinished document processing"
              className="rounded-[8px] border border-[color-mix(in_srgb,var(--warning)_40%,transparent)] bg-[var(--warning-soft)] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="flex items-start gap-3 min-w-0">
                <AlertTriangle
                  size={18}
                  className="text-[var(--warning)] shrink-0 mt-0.5"
                  aria-hidden="true"
                />
                <div className="min-w-0 space-y-0.5">
                  <h2 className="text-sm font-semibold text-[var(--text)]">
                    Unfinished processing ({unfinishedDocs.length})
                  </h2>
                  <p className="text-xs text-[var(--text-muted)] break-words">
                    {cleanDocName(unfinishedDocs[0].name)}{' '}
                    {unfinishedDocs[0].status === 'Failed'
                      ? 'needs attention before it can answer questions.'
                      : 'is still preparing pages for search.'}
                  </p>
                </div>
              </div>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => onNavigate('documents')}
                className="shrink-0"
              >
                Review in Documents
              </Button>
            </section>
          )}

          {/* Primary Section: Continue Studying */}
          <section aria-labelledby="continue-studying-heading" className="space-y-4">
            <h2
              id="continue-studying-heading"
              className="font-display text-xl sm:text-2xl font-medium text-[var(--text)]"
            >
              Continue studying
            </h2>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* 1. Most Recent Document */}
              {recentDoc && (
                <article className="rounded-[8px] p-5 sm:p-6 border border-[var(--border-strong)] bg-[var(--surface)] flex flex-col justify-between gap-4 min-w-0">
                  <div className="space-y-2.5 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="mono text-[11px] uppercase tracking-[0.06em]">
                        Recent reading
                      </span>
                      <StatusBadge status={getFriendlyDocStatus(recentDoc)} size="sm" />
                    </div>
                    <h3
                      className="font-display text-lg sm:text-xl font-medium text-[var(--text)] leading-snug break-words"
                      title={recentDoc.name}
                    >
                      {cleanDocName(recentDoc.name)}
                    </h3>
                    <p className="mono text-xs">
                      {recentDoc.pageCount} {recentDoc.pageCount === 1 ? 'page' : 'pages'} · added{' '}
                      {formatShortDate(recentDoc.uploadedAt)}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-[var(--border)]">
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() =>
                        onOpenInReadingDesk
                          ? onOpenInReadingDesk(recentDoc.id)
                          : onOpenDocument(recentDoc.id)
                      }
                      leftIcon={<BookOpen size={14} />}
                    >
                      Open PDF
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => onOpenDocument(recentDoc.id)}
                      leftIcon={<MessageSquare size={14} />}
                    >
                      Ask a question
                    </Button>
                  </div>
                </article>
              )}

              {/* 2. Last Question / Active Thread */}
              <article className="rounded-[8px] p-5 sm:p-6 border border-[var(--border)] bg-[var(--surface)] flex flex-col justify-between gap-4 min-w-0">
                <div className="space-y-2.5 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="mono text-[11px] uppercase tracking-[0.06em]">
                      {lastQuestion ? 'Last question' : 'Study thread'}
                    </span>
                    {recentConv && (
                      <span className="mono text-[11px] inline-flex items-center gap-1">
                        <Clock size={12} aria-hidden="true" />
                        {formatShortDate(recentConv.updatedAt)}
                      </span>
                    )}
                  </div>

                  {lastQuestion ? (
                    <>
                      <h3
                        className="font-display text-lg sm:text-xl font-medium text-[var(--text)] leading-snug line-clamp-2"
                      >
                        &ldquo;{lastQuestion.content}&rdquo;
                      </h3>
                      {recentConv && (
                        <p className="text-xs text-[var(--text-muted)] truncate">
                          In thread: {recentConv.title}
                        </p>
                      )}
                    </>
                  ) : recentConv ? (
                    <>
                      <h3 className="font-display text-lg sm:text-xl font-medium text-[var(--text)] truncate">
                        {recentConv.title}
                      </h3>
                      <p className="text-xs text-[var(--text-muted)]">
                        Resume your conversation in the workspace.
                      </p>
                    </>
                  ) : (
                    <>
                      <h3 className="font-display text-lg sm:text-xl font-medium text-[var(--text)]">
                        No questions asked yet
                      </h3>
                      <p className="text-xs text-[var(--text-muted)] leading-relaxed">
                        Open the workspace to ask a question and trace answers back to exact pages.
                      </p>
                    </>
                  )}
                </div>

                <div className="pt-3 border-t border-[var(--border)]">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => onNavigate('workspace')}
                    rightIcon={<ArrowRight size={14} />}
                  >
                    {recentConv || lastQuestion ? 'Resume thread' : 'Ask first question'}
                  </Button>
                </div>
              </article>
            </div>
          </section>

          {/* Latest Saved Answer in Notebook */}
          {recentNote && (
            <section
              aria-labelledby="saved-note-heading"
              className="rounded-[8px] border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-6 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="mono text-[11px] uppercase tracking-[0.06em] inline-flex items-center gap-1.5">
                  <Bookmark size={12} className="text-[var(--accent-ink)]" aria-hidden="true" />
                  Latest saved answer
                </span>
                <span className="mono text-[11px]">
                  {cleanDocName(recentNote.documentName || 'Saved note')} · {formatShortDate(recentNote.createdAt)}
                </span>
              </div>

              <h2
                id="saved-note-heading"
                className="font-display text-lg font-medium text-[var(--text)] leading-snug"
              >
                {recentNote.title || recentNote.question}
              </h2>

              <p className="text-sm text-[var(--text-muted)] leading-relaxed line-clamp-2 max-w-[70ch]">
                {recentNote.answer}
              </p>

              <div className="pt-1">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => onNavigate('notebook')}
                  rightIcon={<ArrowRight size={14} />}
                >
                  Open Notebook
                </Button>
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
};
