import React, { useEffect, useRef, useState, useCallback, useId } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  ZoomIn,
  ZoomOut,
  Maximize2,
  FileText,
  AlertTriangle,
  Copy,
  Check,
  X,
  Search,
  PanelLeft,
  ArrowUp,
  ArrowDown,
  Loader2,
  Download,
} from 'lucide-react';
import * as pdfjsLib from 'pdfjs-dist';
import { Citation, DocumentRecord } from '../../types/index.ts';
import { StatusBadge } from '../ui/Badge.tsx';
import { Button, IconButton } from '../ui/Button.tsx';

// Configure PDF.js worker
if (typeof window !== 'undefined') {
  try {
    pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
      'pdfjs-dist/build/pdf.worker.min.mjs',
      import.meta.url
    ).toString();
  } catch {
    pdfjsLib.GlobalWorkerOptions.workerSrc = `https://unpkg.com/pdfjs-dist@${pdfjsLib.version}/build/pdf.worker.min.mjs`;
  }
}

interface PDFViewerProps {
  blob: Blob | null | undefined;
  documentName?: string;
  activeCitation?: Citation | null;
  onCloseCitation?: () => void;
  onCloseDesk: () => void;
  allDocuments?: DocumentRecord[];
  currentDocumentId?: string;
  onSelectDocument?: (docId: string) => void;
  initialPage?: number;
  onPageChange?: (docId: string, pageNumber: number) => void;
  onDownload?: () => void;
}

export const PDFViewer: React.FC<PDFViewerProps> = ({
  blob,
  documentName = 'Document',
  activeCitation,
  onCloseCitation,
  onCloseDesk,
  allDocuments = [],
  currentDocumentId,
  onSelectDocument,
  initialPage = 1,
  onPageChange,
  onDownload,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const baseViewportWidth = useRef<number>(600);
  const cachedPdfDocRef = useRef<pdfjsLib.PDFDocumentProxy | null>(null);
  const docSelectId = useId();
  const pageInputId = useId();
  const searchInputId = useId();

  const [currentPage, setCurrentPage] = useState<number>(initialPage);
  const [pageInput, setPageInput] = useState<string>(String(initialPage));
  const [totalPages, setTotalPages] = useState<number>(1);
  const [scale, setScale] = useState<number>(1.15);
  const [loading, setLoading] = useState<boolean>(false);
  const [renderError, setRenderError] = useState<string | null>(null);
  const [copied, setCopied] = useState<boolean>(false);

  const [showThumbnails, setShowThumbnails] = useState<boolean>(false);
  const [showSearchBar, setShowSearchBar] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [searchMatches, setSearchMatches] = useState<Array<{ pageNumber: number; count: number }>>([]);
  const [currentMatchIdx, setCurrentMatchIdx] = useState<number>(0);
  const [isSearching, setIsSearching] = useState<boolean>(false);

  useEffect(() => {
    if (activeCitation && activeCitation.pageNumber) {
      setCurrentPage(activeCitation.pageNumber);
      setPageInput(String(activeCitation.pageNumber));
    } else if (initialPage) {
      setCurrentPage(initialPage);
      setPageInput(String(initialPage));
    }
  }, [activeCitation, initialPage, currentDocumentId]);

  useEffect(() => {
    setPageInput(String(currentPage));
    if (currentDocumentId && onPageChange) {
      onPageChange(currentDocumentId, currentPage);
    }
  }, [currentPage, currentDocumentId, onPageChange]);

  const renderCurrentPage = useCallback(async () => {
    if (!blob) return;

    setLoading(true);
    setRenderError(null);

    let pdfDoc = cachedPdfDocRef.current;
    try {
      const canvas = canvasRef.current;
      if (!canvas) return;

      if (!pdfDoc) {
        const arrayBuffer = await blob.arrayBuffer();
        const loadingTask = pdfjsLib.getDocument({
          data: new Uint8Array(arrayBuffer),
          useWorkerFetch: false,
          useSystemFonts: true,
        });
        pdfDoc = await loadingTask.promise;
        cachedPdfDocRef.current = pdfDoc;
        setTotalPages(pdfDoc.numPages);
      }

      const safePage = Math.max(1, Math.min(currentPage, pdfDoc.numPages));
      const page = await pdfDoc.getPage(safePage);
      const viewport = page.getViewport({ scale });
      baseViewportWidth.current = page.getViewport({ scale: 1 }).width;

      canvas.width = Math.floor(viewport.width);
      canvas.height = Math.floor(viewport.height);
      const context = canvas.getContext('2d');
      if (!context) return;

      context.fillStyle = '#FFFFFF';
      context.fillRect(0, 0, canvas.width, canvas.height);

      const renderTask = page.render({
        canvasContext: context,
        canvas: canvas as any,
        viewport,
      });
      await renderTask.promise;
    } catch (err: any) {
      console.error('Failed to render PDF page:', err);
      setRenderError(err.message || 'Could not display this PDF page.');
    } finally {
      setLoading(false);
    }
  }, [blob, currentPage, scale]);

  useEffect(() => {
    cachedPdfDocRef.current = null;
    setSearchMatches([]);
    setSearchQuery('');
  }, [blob]);

  useEffect(() => {
    renderCurrentPage();
  }, [renderCurrentPage]);

  const handlePrevPage = useCallback(() => {
    setCurrentPage((prev) => Math.max(1, prev - 1));
  }, []);

  const handleNextPage = useCallback(() => {
    setCurrentPage((prev) => Math.min(totalPages, prev + 1));
  }, [totalPages]);

  const handlePageInputSubmit = (e: React.FormEvent | React.KeyboardEvent) => {
    e.preventDefault();
    const val = parseInt(pageInput, 10);
    if (!isNaN(val) && val >= 1 && val <= totalPages) {
      setCurrentPage(val);
    } else {
      setPageInput(String(currentPage));
    }
  };

  const handleZoomIn = useCallback(() => {
    setScale((prev) => Math.min(Number((prev + 0.2).toFixed(2)), 2.6));
  }, []);

  const handleZoomOut = useCallback(() => {
    setScale((prev) => Math.max(Number((prev - 0.2).toFixed(2)), 0.6));
  }, []);

  const handleFitWidth = useCallback(() => {
    if (containerRef.current && baseViewportWidth.current > 0) {
      const containerWidth = containerRef.current.clientWidth - 48;
      const calculated = containerWidth / baseViewportWidth.current;
      setScale(Math.max(0.65, Math.min(2.5, Number(calculated.toFixed(2)))));
    } else {
      setScale(1.15);
    }
  }, []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInput = target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName);

      if (isInput) return;

      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        handlePrevPage();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        handleNextPage();
      } else if (e.key === '+' || e.key === '=') {
        e.preventDefault();
        handleZoomIn();
      } else if (e.key === '-') {
        e.preventDefault();
        handleZoomOut();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handlePrevPage, handleNextPage, handleZoomIn, handleZoomOut]);

  const handleCopyQuote = async () => {
    if (!activeCitation?.quote) return;
    try {
      await navigator.clipboard.writeText(activeCitation.quote);
    } catch {
      // ignore clipboard errors
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleSearch = async (query: string) => {
    const q = query.trim().toLowerCase();
    if (!q || !cachedPdfDocRef.current) {
      setSearchMatches([]);
      setCurrentMatchIdx(0);
      return;
    }
    setIsSearching(true);
    try {
      const pdf = cachedPdfDocRef.current;
      const matches: Array<{ pageNumber: number; count: number }> = [];

      for (let p = 1; p <= pdf.numPages; p++) {
        const page = await pdf.getPage(p);
        const textContent = await page.getTextContent();
        const fullText = textContent.items
          .map((item: any) => ('str' in item ? item.str : ''))
          .join(' ')
          .toLowerCase();

        const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const count = (fullText.match(new RegExp(escaped, 'gi')) || []).length;
        if (count > 0) {
          matches.push({ pageNumber: p, count });
        }
      }

      setSearchMatches(matches);
      setCurrentMatchIdx(0);
      if (matches.length > 0) {
        setCurrentPage(matches[0].pageNumber);
      }
    } catch (err) {
      console.error('Search in PDF failed:', err);
    } finally {
      setIsSearching(false);
    }
  };

  const handleNextSearchMatch = () => {
    if (searchMatches.length === 0) return;
    const next = (currentMatchIdx + 1) % searchMatches.length;
    setCurrentMatchIdx(next);
    setCurrentPage(searchMatches[next].pageNumber);
  };

  const handlePrevSearchMatch = () => {
    if (searchMatches.length === 0) return;
    const prev = (currentMatchIdx - 1 + searchMatches.length) % searchMatches.length;
    setCurrentMatchIdx(prev);
    setCurrentPage(searchMatches[prev].pageNumber);
  };

  const cleanDocTitle =
    documentName.replace(/\.pdf$/i, '').replace(/_/g, ' ').replace(/\s+/g, ' ').trim() ||
    documentName;

  return (
    <div className="h-full min-h-0 flex flex-col gap-3 p-3 sm:p-4 bg-[var(--surface)] text-[var(--text)] select-none">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[var(--border)] shrink-0">
        <div className="flex items-center gap-2 min-w-0 max-w-full sm:max-w-[260px]">
          <FileText size={16} className="text-[var(--accent)] shrink-0" aria-hidden="true" />
          {allDocuments.length > 0 && onSelectDocument ? (
            <div className="min-w-0 flex-1">
              <label htmlFor={docSelectId} className="sr-only">
                Select document
              </label>
              <select
                id={docSelectId}
                value={currentDocumentId || ''}
                onChange={(e) => onSelectDocument(e.target.value)}
                className="w-full min-h-[40px] text-xs font-semibold text-[var(--text)] bg-[var(--surface-subtle)] border border-[var(--border-strong)] rounded-[6px] px-2.5 py-1.5 truncate cursor-pointer"
                title={documentName}
              >
                {allDocuments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name.replace(/\.pdf$/i, '').replace(/_/g, ' ').replace(/\s+/g, ' ').trim() || d.name}
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <span className="text-sm font-semibold text-[var(--text)] truncate" title={documentName}>
              {cleanDocTitle}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          <IconButton
            aria-label={showThumbnails ? 'Hide pages sidebar' : 'Show pages sidebar'}
            variant={showThumbnails ? 'primary' : 'secondary'}
            size="sm"
            onClick={() => setShowThumbnails((prev) => !prev)}
          >
            <PanelLeft size={15} />
          </IconButton>

          <IconButton
            aria-label="Find in PDF"
            variant={showSearchBar || searchQuery ? 'primary' : 'secondary'}
            size="sm"
            onClick={() => setShowSearchBar((prev) => !prev)}
          >
            <Search size={15} />
          </IconButton>

          {/* Page controls */}
          <div className="flex items-center bg-[var(--surface-subtle)] border border-[var(--border)] rounded-[6px] px-1">
            <IconButton
              aria-label="Previous page"
              size="sm"
              onClick={handlePrevPage}
              disabled={currentPage <= 1 || loading}
            >
              <ChevronLeft size={15} />
            </IconButton>

            <form onSubmit={handlePageInputSubmit} className="inline-flex items-center px-1">
              <label htmlFor={pageInputId} className="sr-only">
                Page number
              </label>
              <input
                id={pageInputId}
                type="text"
                inputMode="numeric"
                value={pageInput}
                onChange={(e) => setPageInput(e.target.value)}
                onBlur={handlePageInputSubmit}
                className="w-9 text-center text-xs font-mono font-semibold bg-transparent text-[var(--text)] rounded-[4px] py-1"
              />
              <span className="text-xs font-mono text-[var(--text-muted)] pr-1">
                / {totalPages || 1}
              </span>
            </form>

            <IconButton
              aria-label="Next page"
              size="sm"
              onClick={handleNextPage}
              disabled={currentPage >= totalPages || loading}
            >
              <ChevronRight size={15} />
            </IconButton>
          </div>

          {/* Zoom controls */}
          <div className="hidden sm:flex items-center bg-[var(--surface-subtle)] border border-[var(--border)] rounded-[6px] px-1">
            <IconButton aria-label="Zoom out" size="sm" onClick={handleZoomOut}>
              <ZoomOut size={14} />
            </IconButton>
            <button
              type="button"
              onClick={handleFitWidth}
              className="min-h-[36px] px-2 text-xs font-mono text-[var(--text)] hover:text-[var(--accent)] font-semibold cursor-pointer"
              title="Fit page to width"
            >
              {Math.round(scale * 100)}%
            </button>
            <IconButton aria-label="Zoom in" size="sm" onClick={handleZoomIn}>
              <ZoomIn size={14} />
            </IconButton>
            <IconButton aria-label="Fit width" size="sm" onClick={handleFitWidth}>
              <Maximize2 size={14} />
            </IconButton>
          </div>

          <IconButton
            aria-label="Download PDF"
            variant="secondary"
            size="sm"
            disabled={!blob && !onDownload}
            onClick={() => {
              if (onDownload) {
                onDownload();
              } else if (blob) {
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = documentName.endsWith('.pdf') ? documentName : `${documentName}.pdf`;
                document.body.appendChild(a);
                a.click();
                document.body.removeChild(a);
                setTimeout(() => URL.revokeObjectURL(url), 1000);
              }
            }}
          >
            <Download size={15} />
          </IconButton>

          <IconButton
            aria-label="Close document viewer"
            variant="secondary"
            size="sm"
            onClick={onCloseDesk}
          >
            <X size={16} />
          </IconButton>
        </div>
      </div>

      {/* Expandable Search Bar */}
      {showSearchBar && (
        <div className="px-3 py-2 bg-[var(--surface-subtle)] border border-[var(--border)] rounded-[8px] flex flex-wrap items-center justify-between gap-2 text-xs shrink-0">
          <div className="flex items-center gap-2 flex-1 min-w-[180px]">
            <Search size={14} className="text-[var(--accent)] shrink-0" aria-hidden="true" />
            <label htmlFor={searchInputId} className="sr-only">
              Find text inside PDF
            </label>
            <input
              id={searchInputId}
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                void handleSearch(e.target.value);
              }}
              placeholder="Find text in this PDF..."
              className="w-full min-h-[36px] bg-[var(--surface)] border border-[var(--border-strong)] rounded-[6px] px-3 py-1 text-xs text-[var(--text)] placeholder:text-[var(--text-muted)]"
              autoFocus
            />
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {isSearching ? (
              <span className="flex items-center gap-1 font-mono text-[11px] text-[var(--text-muted)]">
                <Loader2 size={12} className="animate-spin text-[var(--accent)]" aria-hidden="true" />
                Searching...
              </span>
            ) : searchMatches.length > 0 ? (
              <span className="font-mono text-[11px] text-[var(--accent)] font-semibold">
                {currentMatchIdx + 1} / {searchMatches.length} pages
              </span>
            ) : searchQuery.trim() ? (
              <span className="font-mono text-[11px] text-[var(--text-muted)]">No matches</span>
            ) : null}

            {searchMatches.length > 0 && (
              <>
                <IconButton aria-label="Previous match" size="sm" onClick={handlePrevSearchMatch}>
                  <ArrowUp size={13} />
                </IconButton>
                <IconButton aria-label="Next match" size="sm" onClick={handleNextSearchMatch}>
                  <ArrowDown size={13} />
                </IconButton>
              </>
            )}

            <IconButton
              aria-label="Close find bar"
              size="sm"
              onClick={() => {
                setShowSearchBar(false);
                setSearchQuery('');
                setSearchMatches([]);
              }}
            >
              <X size={13} />
            </IconButton>
          </div>
        </div>
      )}

      {/* Cited Excerpt Banner */}
      {activeCitation && (
        <div className="bg-[var(--warning-soft)] border border-[color-mix(in_srgb,var(--warning)_40%,transparent)] rounded-[8px] p-3 shrink-0 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <span className="px-2 py-0.5 rounded-[4px] bg-[var(--accent)] text-[var(--on-accent)] font-mono font-semibold text-xs">
                [{activeCitation.marker}]
              </span>
              <span className="font-sans font-semibold text-xs text-[var(--text)]">
                Cited passage on page {activeCitation.pageNumber}
              </span>
              <StatusBadge
                status={
                  activeCitation.sourceDeleted
                    ? 'Source Deleted'
                    : activeCitation.verified
                    ? 'Verified'
                    : 'Unverified'
                }
                size="sm"
              />
            </div>

            <div className="flex items-center gap-1.5">
              <Button
                variant="secondary"
                size="sm"
                onClick={handleCopyQuote}
                leftIcon={copied ? <Check size={13} className="text-[var(--success)]" /> : <Copy size={13} />}
              >
                {copied ? 'Copied' : 'Copy excerpt'}
              </Button>
              {onCloseCitation && (
                <IconButton aria-label="Dismiss cited excerpt" size="sm" onClick={onCloseCitation}>
                  <X size={14} />
                </IconButton>
              )}
            </div>
          </div>

          <blockquote className="text-xs text-[var(--text)] leading-relaxed max-h-24 overflow-y-auto bg-[var(--surface)] p-2.5 rounded-[6px] border border-[var(--border)] font-serif italic">
            &ldquo;{activeCitation.quote || 'No verbatim quote available.'}&rdquo;
          </blockquote>

          {!activeCitation.verified && !activeCitation.sourceDeleted && (
            <div className="flex items-center gap-1.5 text-xs text-[var(--danger)] font-sans">
              <AlertTriangle size={14} className="shrink-0" aria-hidden="true" />
              <span>Exact quote match was not confirmed on this page.</span>
            </div>
          )}
        </div>
      )}

      {/* Canvas & Page Thumbnails */}
      <div className="flex-1 min-h-0 flex flex-row overflow-hidden bg-[var(--surface-subtle)] rounded-[8px] border border-[var(--border)]">
        {showThumbnails && (
          <aside
            aria-label="Document pages"
            className="w-24 sm:w-28 shrink-0 bg-[var(--surface)] border-r border-[var(--border)] overflow-y-auto overscroll-contain p-2 space-y-2 z-10"
          >
            <div className="text-[11px] font-mono text-[var(--text-muted)] px-1 font-semibold">
              Pages ({totalPages})
            </div>
            {Array.from({ length: totalPages }, (_, i) => i + 1).map((pNum) => {
              const isSelected = currentPage === pNum;
              return (
                <button
                  key={pNum}
                  type="button"
                  onClick={() => setCurrentPage(pNum)}
                  className={`w-full p-2 rounded-[6px] text-center transition-colors cursor-pointer border ${
                    isSelected
                      ? 'bg-[var(--accent)] text-[var(--on-accent)] border-[var(--accent)] font-semibold'
                      : 'bg-[var(--surface-subtle)] hover:bg-[var(--surface)] text-[var(--text)] border-[var(--border)]'
                  }`}
                >
                  <div className="text-[11px] font-mono mb-1">p.{pNum}</div>
                  <div className="w-full h-9 rounded-[4px] border border-dashed border-current/30 flex items-center justify-center opacity-75">
                    <FileText size={14} aria-hidden="true" />
                  </div>
                </button>
              );
            })}
          </aside>
        )}

        <div
          ref={containerRef}
          className="flex-1 min-h-0 overflow-y-auto overflow-x-auto overscroll-contain p-4 sm:p-6 flex items-start justify-center"
        >
          {loading || blob === null ? (
            <div className="flex flex-col items-center justify-center h-64 text-[var(--text-muted)] gap-3">
              <div className="w-8 h-8 border-2 border-[var(--border)] border-t-[var(--accent)] rounded-full animate-spin" />
              <span className="font-mono text-xs">
                {blob === null ? 'Opening document...' : `Loading page ${currentPage}...`}
              </span>
            </div>
          ) : renderError ? (
            <div className="bg-[var(--surface)] border border-[var(--border)] p-5 rounded-[8px] text-center max-w-md my-8 text-[var(--text)]">
              <AlertTriangle size={22} className="mx-auto mb-2 text-[var(--warning)]" aria-hidden="true" />
              <h3 className="font-semibold text-sm mb-1">Could not display page</h3>
              <p className="text-xs text-[var(--text-muted)]">{renderError}</p>
            </div>
          ) : !blob ? (
            <div className="bg-[var(--surface)] border border-[var(--border)] p-5 rounded-[8px] text-center max-w-md my-8 text-[var(--text)]">
              <AlertTriangle size={22} className="mx-auto mb-2 text-[var(--warning)]" aria-hidden="true" />
              <h3 className="font-semibold text-sm mb-1">No document selected</h3>
              <p className="text-xs text-[var(--text-muted)]">
                Choose a document from your library to view its pages.
              </p>
            </div>
          ) : (
            <div className="relative bg-white rounded-[6px] border border-[var(--border-strong)]">
              <canvas
                ref={canvasRef}
                role="img"
                aria-label={`${documentName}, page ${currentPage} of ${totalPages}`}
                className="block max-w-none rounded-[6px]"
              />

              {activeCitation && activeCitation.pageNumber === currentPage && activeCitation.quote && (
                <div className="absolute inset-x-4 top-6 p-3 rounded-[6px] text-xs font-serif text-[#20201D] pointer-events-none bg-[#F5E8C9] border border-[#8B5E13]">
                  <div className="flex items-center gap-1.5 mb-1 font-mono text-[10px] uppercase tracking-wider font-semibold text-[#8B5E13]">
                    <span>[{activeCitation.marker}]</span>
                    <span>Cited excerpt</span>
                  </div>
                  &ldquo;{activeCitation.quote}&rdquo;
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
