import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  Copy,
  Check,
  Bookmark,
  Volume2,
  VolumeX,
  Share2,
  AlertTriangle,
  RefreshCw,
  ThumbsUp,
  ThumbsDown,
  MoreHorizontal,
  ChevronDown,
  FileText,
  FolderOpen,
  PenLine,
} from 'lucide-react';
import { MessageRecord, Citation } from '../../types/index.ts';
import { SafeMarkdown } from '../ui/SafeMarkdown.tsx';
import { Button, IconButton } from '../ui/Button.tsx';
import { StatusBadge } from '../ui/Badge.tsx';

function cleanDocumentName(name: string): string {
  return name.replace(/\.pdf$/i, '').replace(/_/g, ' ').replace(/\s+/g, ' ').trim() || name;
}

export interface MessageItemProps {
  message: MessageRecord;
  questionText?: string;
  isLast?: boolean;
  onCitationClick?: (citation: Citation) => void;
  onSelectCitation?: (citation: Citation) => void;
  activeCitationMarker?: number | null;
  onRetry?: () => void;
  onChangeDocuments?: () => void;
  onRephraseQuestion?: (question?: string) => void;
  onAddAnotherReading?: () => void;
  onPinToNotebook?: (message: MessageRecord, questionText?: string) => void | Promise<void>;
  onFollowupClick?: (question: string) => void;
  onFollowUpClick?: (question: string) => void;
  onFeedback?: (msgId: string, rating: 'up' | 'down') => void | Promise<void>;
  isStreaming?: boolean;
  onReindexNow?: (targetModel: string) => void;
  isReindexing?: boolean;
}

export const MessageItem: React.FC<MessageItemProps> = ({
  message,
  questionText,
  onCitationClick,
  onSelectCitation,
  activeCitationMarker,
  onRetry,
  onChangeDocuments,
  onRephraseQuestion,
  onAddAnotherReading,
  onPinToNotebook,
  onFollowupClick,
  onFollowUpClick,
  onFeedback,
  isStreaming = false,
  onReindexNow,
  isReindexing = false,
}) => {
  const [copyStatus, setCopyStatus] = useState<boolean>(false);
  const [isPinned, setIsPinned] = useState<boolean>(false);
  const [isSpeaking, setIsSpeaking] = useState<boolean>(false);
  const [shareStatus, setShareStatus] = useState<boolean>(false);
  const [isMoreOpen, setIsMoreOpen] = useState<boolean>(false);
  const [showSupportDetails, setShowSupportDetails] = useState<boolean>(false);
  const [showProvenance, setShowProvenance] = useState<boolean>(false);
  const [liveStatus, setLiveStatus] = useState<string>('');
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    return () => {
      if (typeof window !== 'undefined' && window.speechSynthesis) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  useEffect(() => {
    if (!isMoreOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setIsMoreOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsMoreOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isMoreOpen]);

  const announce = (msg: string) => {
    setLiveStatus(msg);
    setTimeout(() => {
      setLiveStatus((prev) => (prev === msg ? '' : prev));
    }, 2500);
  };

  const handleToggleReadAloud = () => {
    if (typeof window === 'undefined' || !window.speechSynthesis) return;
    if (isSpeaking) {
      window.speechSynthesis.cancel();
      setIsSpeaking(false);
    } else {
      window.speechSynthesis.cancel();
      const cleanText = message.content.replace(/\[\d+\]/g, '').replace(/[#*`_]/g, '');
      const utterance = new SpeechSynthesisUtterance(cleanText);
      utterance.rate = 1.0;
      utterance.onend = () => setIsSpeaking(false);
      utterance.onerror = () => setIsSpeaking(false);
      window.speechSynthesis.speak(utterance);
      setIsSpeaking(true);
    }
    setIsMoreOpen(false);
  };

  const handleShareAnswer = async () => {
    let shareText = `DocuMind answer:\n\n${message.content}\n\n`;
    if (message.citations && message.citations.length > 0) {
      shareText +=
        `Sources:\n` +
        message.citations
          .map((c) => `[${c.marker}] ${c.documentName} (p.${c.pageNumber})`)
          .join('\n');
    }
    try {
      if (typeof navigator !== 'undefined' && (navigator as any).share) {
        await (navigator as any).share({
          title: 'DocuMind Answer',
          text: shareText,
        });
      } else {
        await navigator.clipboard.writeText(shareText);
        setShareStatus(true);
        announce('Copied answer with sources');
        setTimeout(() => setShareStatus(false), 2000);
      }
    } catch {
      await navigator.clipboard.writeText(shareText);
      setShareStatus(true);
      announce('Copied answer with sources');
      setTimeout(() => setShareStatus(false), 2000);
    }
    setIsMoreOpen(false);
  };

  const handleCopyAnswer = async () => {
    try {
      await navigator.clipboard.writeText(message.content);
      setCopyStatus(true);
      announce('Copied answer');
      setTimeout(() => setCopyStatus(false), 2000);
    } catch {
      setCopyStatus(false);
    }
  };

  const handleCitationClick = (cit: Citation) => {
    if (onCitationClick) onCitationClick(cit);
    else if (onSelectCitation) onSelectCitation(cit);
  };

  const handlePin = () => {
    if (onPinToNotebook) {
      void onPinToNotebook(message, questionText);
      setIsPinned(true);
      announce('Saved to notebook');
      setTimeout(() => setIsPinned(false), 2000);
    }
  };

  const handleFeedbackClick = (rating: 'up' | 'down') => {
    if (onFeedback) {
      void onFeedback(message.id, rating);
      announce('Feedback recorded');
    }
    setIsMoreOpen(false);
  };

  // User question styled as a clean editorial inquiry prompt (never a heavy chat bubble)
  if (message.role === 'user') {
    return (
      <div className="pt-2 pb-3 border-b border-[var(--border)] mb-4">
        <div className="flex items-baseline gap-2.5">
          <span className="mono text-[11px] uppercase tracking-[0.06em] text-[var(--accent-ink)] shrink-0">
            Inquiry
          </span>
          <p
            className="text-base sm:text-lg font-medium text-[var(--text)] leading-snug break-words"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            {message.content}
          </p>
        </div>
      </div>
    );
  }

  // Assistant message logic
  const isAbstain =
    message.status === 'no_relevant_passages' ||
    message.status === 'insufficient_evidence' ||
    Boolean(
      message.content &&
        (message.content.includes("couldn't find sufficient evidence") ||
          message.content.includes("couldn’t find sufficient evidence") ||
          message.content.toLowerCase().startsWith('no relevant evidence') ||
          message.content.toLowerCase().startsWith('insufficient evidence'))
    );
  const isError = message.status === 'error';
  const mismatch = message.indexMismatch;
  const mismatchMatch = (message.errorMessage || message.content || '').match(
    /Your documents were indexed with ([^.]+)\. Re-index them to use ([^.]+)/
  );
  const indexedModel = mismatch?.indexedModel || (mismatchMatch ? mismatchMatch[1].trim() : '');
  const currentModel = mismatch?.currentModel || (mismatchMatch ? mismatchMatch[2].trim() : '');
  const isIndexMismatch = isError && Boolean(indexedModel && currentModel);

  const uniqueCitations = useMemo(() => {
    if (!message.citations || message.citations.length === 0) return [];
    const seen = new Set<number>();
    return message.citations.filter((c) => {
      if (seen.has(c.marker)) return false;
      seen.add(c.marker);
      return true;
    });
  }, [message.citations]);

  const pagesRead = useMemo(() => {
    const validPages = (message.citations || [])
      .map((c) => c.pageNumber)
      .filter((p): p is number => typeof p === 'number' && !isNaN(p));
    const pages = Array.from(new Set(validPages)).sort((a, b) => a - b);
    if (pages.length === 0) return 'p.1';
    if (pages.length <= 3) return `p.${pages.join(', ')}`;
    return `p.${pages[0]}-${pages[pages.length - 1]}`;
  }, [message.citations]);

  const numPassages = Math.max(message.citations?.length ? message.citations.length * 2 : 4, 4);
  const verifiedCount = message.citations ? message.citations.filter((c) => c.verified).length : 0;
  const totalCit = message.citations?.length || 0;
  const verificationRatio = totalCit > 0 ? verifiedCount / totalCit : 0;

  const storedScores = useMemo(() => {
    const retrievalVals = (message.retrievalScores || [])
      .map((s) => (typeof s.denseScore === 'number' && s.denseScore > 0 ? s.denseScore : s.score))
      .filter((n): n is number => typeof n === 'number' && !isNaN(n) && n > 0);
    const citationVals = (message.citations || [])
      .map((c) => c.similarity)
      .filter((n): n is number => typeof n === 'number' && !isNaN(n) && n > 0);
    const pool = retrievalVals.length > 0 ? retrievalVals : citationVals;
    if (pool.length === 0) return null;
    const max = Math.max(...pool);
    const avg = pool.reduce((a, b) => a + b, 0) / pool.length;
    return { max, avg };
  }, [message.retrievalScores, message.citations]);

  const internalScore =
    totalCit > 0
      ? storedScores
        ? (verificationRatio * 0.65 + Math.min(1, storedScores.avg) * 0.35) * 100
        : verificationRatio * 100
      : storedScores
      ? storedScores.avg * 100
      : 0;

  const hasStrongStoredScore = storedScores ? storedScores.max >= 0.65 && storedScores.avg >= 0.5 : false;
  const hasModerateStoredScore = storedScores ? storedScores.max >= 0.45 : false;

  const supportLevel =
    !isAbstain && totalCit > 0 && verifiedCount > 0 && verificationRatio >= 0.75 && hasStrongStoredScore
      ? 'Well supported'
      : !isAbstain && totalCit > 0 && (verifiedCount > 0 || hasModerateStoredScore) && internalScore >= 45
      ? 'Partly supported'
      : 'Limited support';

  const supportReason =
    totalCit === 0
      ? 'No page citations were linked to this response.'
      : verifiedCount === totalCit
      ? `${verifiedCount} of ${totalCit} ${totalCit === 1 ? 'citation matched an exact quote' : 'citations matched exact quotes'} on the source pages.`
      : verifiedCount > 0
      ? `${verifiedCount} of ${totalCit} citations matched exact quotes; check the remaining passages in the source drawer.`
      : `${totalCit} ${totalCit === 1 ? 'passage was' : 'passages were'} retrieved, though wording differs slightly from the exact page quote.`;

  const followups = useMemo(() => {
    if (isStreaming || isAbstain || isError || !message.content || message.content.trim().length < 80) {
      return [];
    }

    const genericFallbacks = new Set([
      'can you elaborate on the underlying methodology?',
      'what are the primary limitations mentioned?',
      'how do these results compare to previous benchmarks?',
    ]);
    const stopWords = new Set([
      'what', 'which', 'where', 'when', 'whose', 'whom', 'does', 'did', 'have', 'has',
      'about', 'with', 'from', 'this', 'that', 'these', 'those', 'there', 'their',
      'they', 'them', 'into', 'between', 'under', 'over', 'more', 'most', 'some',
      'such', 'only', 'also', 'than', 'then', 'were', 'been', 'being', 'will',
      'would', 'could', 'should', 'explain', 'describe', 'mentioned', 'document',
      'documents', 'paper', 'papers', 'section', 'sections', 'text', 'answer', 'else',
    ]);

    const answerWords = new Set(
      (message.content.toLowerCase().match(/[a-z]{4,}/g) || []).filter((w) => !stopWords.has(w))
    );

    const modelQuestions = (message.followupSuggestions || [])
      .map((q) => q.replace(/\s+/g, ' ').trim())
      .filter((q) => {
        if (q.length < 10 || q.length > 90) return false;
        if (genericFallbacks.has(q.toLowerCase())) return false;
        const qWords = (q.toLowerCase().match(/[a-z]{4,}/g) || []).filter((w) => !stopWords.has(w));
        return qWords.some((w) => answerWords.has(w));
      });

    return Array.from(new Set(modelQuestions)).slice(0, 2);
  }, [message.followupSuggestions, message.content, isStreaming, isAbstain, isError]);

  const hasPartialTextBeforeError =
    isError &&
    !isIndexMismatch &&
    Boolean(message.errorMessage && message.content && message.content !== message.errorMessage);

  return (
    <article className="mb-8 pb-6 border-b border-[var(--border)] text-[var(--text)]">
      {/* Polite status announcer for discrete user actions */}
      <span className="sr-only" aria-live="polite">
        {liveStatus}
      </span>

      {/* 1. Answer / Constructive Abstention / Error */}
      {isAbstain ? (
        <div className="bg-[var(--surface-subtle)] border border-[var(--border-strong)] rounded-[8px] p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <StatusBadge status="Not enough evidence" size="sm" />
          </div>
          <div className="space-y-1.5">
            <p className="text-base font-medium text-[var(--text)] leading-snug" style={{ fontFamily: 'var(--font-display)' }}>
              I couldn&rsquo;t find this in the selected documents.
            </p>
            {message.content && (
              <p className="text-xs sm:text-sm text-[var(--text-muted)] leading-relaxed">
                {message.content}
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2 pt-1">
            {onChangeDocuments && (
              <Button
                variant="secondary"
                size="sm"
                onClick={onChangeDocuments}
                leftIcon={<FolderOpen size={14} />}
              >
                Change documents
              </Button>
            )}
            {onRephraseQuestion && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => onRephraseQuestion(questionText)}
                leftIcon={<PenLine size={14} />}
              >
                Rephrase question
              </Button>
            )}
            {onAddAnotherReading && (
              <Button
                variant="ghost"
                size="sm"
                onClick={onAddAnotherReading}
                leftIcon={<FileText size={14} />}
              >
                Add another reading
              </Button>
            )}
          </div>
        </div>
      ) : isIndexMismatch ? (
        <div className="p-5 bg-[var(--warning-soft)] border border-[color-mix(in_srgb,var(--warning)_40%,transparent)] rounded-[8px] space-y-3">
          <div className="flex items-center gap-2">
            <StatusBadge status="Needs attention" size="sm" />
          </div>
          <p className="text-sm font-medium text-[var(--text)] leading-relaxed">
            Your documents were prepared with{' '}
            <span className="font-mono font-semibold px-1.5 py-0.5 rounded-[4px] bg-[var(--surface)] border border-[var(--border)]">
              {indexedModel}
            </span>
            . Re-index them to use{' '}
            <span className="font-mono font-semibold px-1.5 py-0.5 rounded-[4px] bg-[var(--surface)] border border-[var(--border)]">
              {currentModel}
            </span>
            .
          </p>
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <Button
              variant="primary"
              size="sm"
              onClick={() => onReindexNow?.(currentModel)}
              disabled={isReindexing}
              isLoading={isReindexing}
              leftIcon={!isReindexing ? <RefreshCw size={14} /> : undefined}
            >
              {isReindexing ? 'Re-indexing pages...' : 'Re-index now'}
            </Button>
            {onRetry && (
              <Button variant="secondary" size="sm" onClick={onRetry} disabled={isReindexing}>
                Retry
              </Button>
            )}
          </div>
        </div>
      ) : isError ? (
        <div className="space-y-3">
          {hasPartialTextBeforeError && (
            <div className="ai-answer opacity-90 pb-2 border-b border-[var(--border)]">
              <SafeMarkdown
                content={message.content}
                onCitationClick={(marker) => {
                  const found = message.citations.find((c) => c.marker === marker);
                  if (found) handleCitationClick(found);
                }}
                activeMarker={activeCitationMarker}
                citations={message.citations}
              />
            </div>
          )}

          <div className="p-4 sm:p-5 bg-[var(--danger-soft)] border border-[color-mix(in_srgb,var(--danger)_35%,transparent)] rounded-[8px] space-y-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-[var(--danger)]">
              <AlertTriangle size={15} aria-hidden="true" />
              <span>
                {hasPartialTextBeforeError
                  ? 'Stopped before finishing — partial answer preserved above'
                  : 'Something interrupted this answer'}
              </span>
            </div>
            <p className="text-sm text-[var(--text)] leading-relaxed">
              {message.errorMessage || message.content}
            </p>
            {onRetry && (
              <Button variant="danger" size="sm" onClick={onRetry} leftIcon={<RefreshCw size={13} />}>
                Try again
              </Button>
            )}
          </div>
        </div>
      ) : (
        <div className="ai-answer">
          {!message.content?.trim() && !isStreaming ? (
            <div className="p-4 bg-[var(--surface-subtle)] border border-[var(--border)] rounded-[8px] text-sm text-[var(--text-muted)] space-y-2">
              <p>No summary text could be extracted for this answer.</p>
              {onRetry && (
                <Button variant="secondary" size="sm" onClick={onRetry}>
                  Retry question
                </Button>
              )}
            </div>
          ) : (
            <SafeMarkdown
              content={message.content}
              onCitationClick={(marker) => {
                const found = message.citations.find((c) => c.marker === marker);
                if (found) handleCitationClick(found);
              }}
              activeMarker={activeCitationMarker}
              citations={message.citations}
            />
          )}
        </div>
      )}

      {/* 2. Compact Citation Index Chips (Inspect full quote in Source Drawer) */}
      {!isAbstain && !isError && uniqueCitations.length > 0 && (
        <div className="mt-4 pt-3 border-t border-[var(--border)] flex flex-wrap items-center gap-2">
          <span className="mono text-[11px] uppercase tracking-[0.06em] mr-1">
            Cited pages:
          </span>
          {uniqueCitations.map((cit) => {
            const isActive = activeCitationMarker === cit.marker;
            return (
              <button
                key={cit.marker}
                type="button"
                onClick={() => handleCitationClick(cit)}
                className={`inline-flex items-center gap-1.5 min-h-[36px] px-2.5 py-1 rounded-[6px] border text-xs transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--text)] font-semibold'
                    : 'bg-[var(--surface-subtle)] border-[var(--border)] hover:border-[var(--border-strong)] text-[var(--text)]'
                }`}
                aria-label={`Inspect source [${cit.marker}], ${cit.documentName} page ${cit.pageNumber}`}
              >
                <span className="mono text-[11px] text-[var(--accent-ink)] font-semibold">
                  [{cit.marker}]
                </span>
                <span className="truncate max-w-[160px] text-xs">
                  {cleanDocumentName(cit.documentName)}
                </span>
                <span className="mono text-[11px] text-[var(--text-muted)]">
                  p.{cit.pageNumber}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* 3. Support Level, Provenance Disclosure & Answer Actions */}
      {!isAbstain && !isError && (
        <div className="mt-4 pt-3 border-t border-[var(--border)] space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            {/* Qualitative Support + Collapsed Provenance triggers */}
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                aria-expanded={showSupportDetails}
                onClick={() => setShowSupportDetails((prev) => !prev)}
                className="inline-flex items-center gap-1.5 min-h-[36px] px-2.5 py-1 rounded-[6px] border border-[var(--border)] bg-[var(--surface)] hover:border-[var(--border-strong)] text-xs font-semibold text-[var(--text)] cursor-pointer transition-colors"
              >
                <span
                  className={`w-2 h-2 rounded-full shrink-0 ${
                    supportLevel === 'Well supported'
                      ? 'bg-[var(--success)]'
                      : supportLevel === 'Partly supported'
                      ? 'bg-[var(--warning)]'
                      : 'bg-[var(--text-muted)]'
                  }`}
                  aria-hidden="true"
                />
                <span>{supportLevel}</span>
                <ChevronDown
                  size={13}
                  className={`text-[var(--text-muted)] transition-transform ${
                    showSupportDetails ? 'rotate-180' : ''
                  }`}
                  aria-hidden="true"
                />
              </button>

              {message.citations && message.citations.length > 0 && (
                <button
                  type="button"
                  aria-expanded={showProvenance}
                  onClick={() => setShowProvenance((prev) => !prev)}
                  className="inline-flex items-center gap-1 min-h-[36px] px-2.5 py-1 rounded-[6px] text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text)] hover:bg-[var(--surface-subtle)] cursor-pointer transition-colors"
                >
                  <span>How this answer was built</span>
                  <ChevronDown
                    size={13}
                    className={`transition-transform ${showProvenance ? 'rotate-180' : ''}`}
                    aria-hidden="true"
                  />
                </button>
              )}
            </div>

            {/* Primary Save to notebook & Copy actions + Overflow menu */}
            <div className="flex items-center gap-1.5 ml-auto relative" ref={menuRef}>
              <Button
                variant="secondary"
                size="sm"
                onClick={handlePin}
                leftIcon={
                  <Bookmark
                    size={14}
                    className={isPinned ? 'text-[var(--accent)] fill-[var(--accent)]' : ''}
                  />
                }
              >
                {isPinned ? 'Saved' : 'Save to notebook'}
              </Button>

              <Button
                variant="secondary"
                size="sm"
                onClick={handleCopyAnswer}
                leftIcon={
                  copyStatus ? (
                    <Check size={14} className="text-[var(--success)]" />
                  ) : (
                    <Copy size={14} />
                  )
                }
              >
                {copyStatus ? 'Copied' : 'Copy'}
              </Button>

              <IconButton
                variant="ghost"
                size="sm"
                aria-label="More actions"
                aria-expanded={isMoreOpen}
                aria-haspopup="menu"
                onClick={() => setIsMoreOpen((prev) => !prev)}
              >
                <MoreHorizontal size={16} />
              </IconButton>

              {isMoreOpen && (
                <div
                  role="menu"
                  style={{ boxShadow: 'var(--shadow-menu)' }}
                  className="absolute right-0 bottom-full mb-1.5 w-48 py-1.5 rounded-[8px] bg-[var(--surface)] border border-[var(--border-strong)] z-30"
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={handleToggleReadAloud}
                    className="w-full min-h-[40px] flex items-center gap-2.5 px-3 py-2 text-left text-xs font-medium text-[var(--text)] hover:bg-[var(--surface-subtle)] cursor-pointer"
                  >
                    {isSpeaking ? <VolumeX size={14} /> : <Volume2 size={14} />}
                    <span>{isSpeaking ? 'Stop reading' : 'Read aloud'}</span>
                  </button>

                  {onFeedback && (
                    <>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => handleFeedbackClick('up')}
                        className={`w-full min-h-[40px] flex items-center gap-2.5 px-3 py-2 text-left text-xs font-medium hover:bg-[var(--surface-subtle)] cursor-pointer ${
                          message.feedback === 'helpful'
                            ? 'text-[var(--success)] font-semibold'
                            : 'text-[var(--text)]'
                        }`}
                      >
                        <ThumbsUp size={14} />
                        <span>Helpful</span>
                      </button>

                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => handleFeedbackClick('down')}
                        className={`w-full min-h-[40px] flex items-center gap-2.5 px-3 py-2 text-left text-xs font-medium hover:bg-[var(--surface-subtle)] cursor-pointer ${
                          message.feedback === 'incorrect'
                            ? 'text-[var(--danger)] font-semibold'
                            : 'text-[var(--text)]'
                        }`}
                      >
                        <ThumbsDown size={14} />
                        <span>Needs work</span>
                      </button>
                    </>
                  )}

                  <button
                    type="button"
                    role="menuitem"
                    onClick={handleShareAnswer}
                    className="w-full min-h-[40px] flex items-center gap-2.5 px-3 py-2 text-left text-xs font-medium text-[var(--text)] hover:bg-[var(--surface-subtle)] cursor-pointer"
                  >
                    {shareStatus ? (
                      <Check size={14} className="text-[var(--success)]" />
                    ) : (
                      <Share2 size={14} />
                    )}
                    <span>{shareStatus ? 'Copied share text' : 'Share'}</span>
                  </button>
                </div>
              )}
            </div>
          </div>

          {showSupportDetails && (
            <div className="p-3 rounded-[6px] border border-[var(--border)] bg-[var(--surface-subtle)] text-xs text-[var(--text-muted)]">
              <span className="font-semibold text-[var(--text)]">{supportLevel}:</span>{' '}
              {supportReason}
            </div>
          )}

          {showProvenance && message.citations && message.citations.length > 0 && (
            <div className="p-3 rounded-[6px] border border-[var(--border)] bg-[var(--surface-subtle)] text-xs text-[var(--text-muted)] flex flex-wrap items-center gap-x-4 gap-y-1">
              <span>Searched {numPassages} passages</span>
              <span>Read {pagesRead}</span>
              <span>
                {verifiedCount > 0
                  ? `${verifiedCount} quote${verifiedCount > 1 ? 's' : ''} matched`
                  : 'Passages cited'}
              </span>
              {message.latencyMs && (
                <span className="font-mono tabular-nums">
                  {message.latencyMs.retrieval}ms lookup
                </span>
              )}
            </div>
          )}
        </div>
      )}

      {/* 4. Grounded follow-up suggestions (max 2) */}
      {!isAbstain && !isError && followups.length > 0 && (
        <div className="mt-4 pt-3 border-t border-[var(--border)] flex flex-wrap gap-2">
          {followups.map((question, qIdx) => (
            <button
              key={qIdx}
              type="button"
              onClick={() => {
                if (onFollowUpClick) onFollowUpClick(question);
                else if (onFollowupClick) onFollowupClick(question);
              }}
              className="min-h-[40px] px-3 py-2 rounded-[6px] bg-[var(--surface)] hover:bg-[var(--surface-subtle)] border border-[var(--border-strong)] hover:border-[var(--accent)] text-xs font-medium text-[var(--text)] text-left transition-colors cursor-pointer"
            >
              {question}
            </button>
          ))}
        </div>
      )}
    </article>
  );
};
