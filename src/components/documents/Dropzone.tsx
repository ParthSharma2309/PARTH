import React, { useId, useRef, useState } from 'react';
import {
  Upload,
  AlertCircle,
  Loader2,
  RotateCcw,
  X,
  CheckCircle2,
  FileText,
  ScanText,
  Clock,
  Slash,
} from 'lucide-react';
import { UploadProgress } from '../../types/index.ts';
import { processDocumentFile } from '../../services/docProcessor.ts';
import { auth } from '../../lib/firebase.ts';
import { Button, IconButton } from '../ui/Button.tsx';
import { StatusBadge, BadgeStatus } from '../ui/Badge.tsx';
import { Progress } from '../ui/Progress.tsx';

const MAX_FILE_SIZE_BYTES = 50 * 1024 * 1024; // 50 MB

export type ExtendedUploadStage =
  | UploadProgress['stage']
  | 'queued'
  | 'uploading'
  | 'reading'
  | 'ocr'
  | 'preparing'
  | 'cancelled';

export interface UploadFileProgress extends Omit<UploadProgress, 'stage'> {
  stage: ExtendedUploadStage;
  loadedBytes?: number;
  totalBytes?: number;
  cancelled?: boolean;
  recoverable?: boolean;
}

interface UploadFileRowProps {
  item: UploadFileProgress;
  onRetry?: (item: UploadFileProgress) => void;
  onRemove?: (documentId: string) => void;
  onCancel?: (documentId: string) => void;
  onChooseAnother?: () => void;
}

function isNonRecoverableMessage(msg: string): boolean {
  return /encrypt|password|corrupt|invalid pdf|malformed|exceeds|50\s*mb|too large|unsupported/i.test(
    msg
  );
}

function mapStageToState(item: UploadFileProgress): {
  label: string;
  badge: BadgeStatus;
  kind: 'queued' | 'active' | 'done' | 'cancelled' | 'recoverable' | 'nonrecoverable';
} {
  if (item.cancelled || item.stage === 'cancelled') {
    return { label: 'Cancelled', badge: 'Cancelled', kind: 'cancelled' };
  }
  const msgLower = (item.message || '').toLowerCase();

  if (item.stage === 'error') {
    const nonRecoverable =
      item.recoverable === false ||
      (item.recoverable === undefined && isNonRecoverableMessage(msgLower));
    if (nonRecoverable) {
      return {
        label: 'Nonrecoverable error',
        badge: 'Nonrecoverable error',
        kind: 'nonrecoverable',
      };
    }
    return {
      label: 'Recoverable error',
      badge: 'Recoverable error',
      kind: 'recoverable',
    };
  }

  switch (item.stage) {
    case 'complete':
      return { label: 'Ready', badge: 'Ready', kind: 'done' };
    case 'queued':
      return { label: 'Queued', badge: 'Queued', kind: 'queued' };
    case 'uploading':
      return { label: 'Uploading', badge: 'Uploading', kind: 'active' };
    case 'ocr':
      return { label: 'Running OCR', badge: 'Running OCR', kind: 'active' };
    case 'reading':
      return { label: 'Reading pages', badge: 'Reading pages', kind: 'active' };
    case 'extracting':
      if (msgLower.includes('queue')) return { label: 'Queued', badge: 'Queued', kind: 'queued' };
      if (msgLower.includes('upload')) return { label: 'Uploading', badge: 'Uploading', kind: 'active' };
      if (msgLower.includes('ocr') || msgLower.includes('scan')) {
        return { label: 'Running OCR', badge: 'Running OCR', kind: 'active' };
      }
      return { label: 'Reading pages', badge: 'Reading pages', kind: 'active' };
    case 'chunking':
    case 'embedding':
    case 'preparing':
    default:
      if (msgLower.includes('ocr')) {
        return { label: 'Running OCR', badge: 'Running OCR', kind: 'active' };
      }
      return {
        label: 'Preparing for questions',
        badge: 'Preparing for questions',
        kind: 'active',
      };
  }
}

export const UploadFileRow: React.FC<UploadFileRowProps> = ({
  item,
  onRetry,
  onRemove,
  onCancel,
  onChooseAnother,
}) => {
  const { label, badge, kind } = mapStageToState(item);
  const isDone = kind === 'done';
  const isError = kind === 'recoverable' || kind === 'nonrecoverable';
  const isCancelled = kind === 'cancelled';

  const hasRealByteProgress =
    typeof item.loadedBytes === 'number' &&
    typeof item.totalBytes === 'number' &&
    item.totalBytes > 0 &&
    kind === 'active';

  const bytePercent = hasRealByteProgress
    ? Math.min(100, Math.max(0, Math.round((item.loadedBytes! / item.totalBytes!) * 100)))
    : undefined;

  const progressTone = isError
    ? 'danger'
    : isDone
    ? 'success'
    : isCancelled
    ? 'warning'
    : 'accent';

  return (
    <div
      className="p-3.5 rounded-[8px] bg-[var(--surface-subtle)] border border-[var(--border)] space-y-2.5"
      data-testid={`upload-row-${item.documentId}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          {isDone ? (
            <CheckCircle2 size={16} className="text-[var(--success)] shrink-0" aria-hidden="true" />
          ) : isError ? (
            <AlertCircle size={16} className="text-[var(--danger)] shrink-0" aria-hidden="true" />
          ) : isCancelled ? (
            <Slash size={16} className="text-[var(--text-muted)] shrink-0" aria-hidden="true" />
          ) : kind === 'queued' ? (
            <Clock size={16} className="text-[var(--text-muted)] shrink-0" aria-hidden="true" />
          ) : label === 'Running OCR' ? (
            <ScanText size={16} className="text-[var(--accent-ink)] shrink-0" aria-hidden="true" />
          ) : (
            <Loader2 size={16} className="text-[var(--accent-ink)] animate-spin shrink-0" aria-hidden="true" />
          )}
          <span className="text-sm font-sans font-semibold text-[var(--text)] truncate">
            {item.fileName}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <StatusBadge status={badge} size="sm" />
          {bytePercent !== undefined && (
            <span className="mono text-xs font-semibold text-[var(--accent-ink)]">
              {bytePercent}%
            </span>
          )}
        </div>
      </div>

      {/* Stage / byte progress bar (never fabricates % on indeterminate stages) */}
      <Progress
        label={`${item.fileName}: ${label}`}
        value={isDone ? 100 : isError || isCancelled ? 0 : bytePercent}
        showPercent={false}
        tone={progressTone}
      />

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-muted)]">
        <span className="min-w-0 break-words">
          {item.message || label}
        </span>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          {(kind === 'active' || kind === 'queued') && onCancel && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => onCancel(item.documentId)}
            >
              Cancel
            </Button>
          )}
          {(kind === 'recoverable' || kind === 'cancelled') && onRetry && (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => onRetry(item)}
              leftIcon={<RotateCcw size={13} />}
            >
              Retry
            </Button>
          )}
          {isError && onChooseAnother && (
            <Button
              variant="ghost"
              size="sm"
              onClick={onChooseAnother}
              leftIcon={<FileText size={13} />}
            >
              Choose another
            </Button>
          )}
          {(isDone || isError || isCancelled) && onRemove && (
            <IconButton
              aria-label={`Remove ${item.fileName}`}
              onClick={() => onRemove(item.documentId)}
              size="sm"
            >
              <X size={14} />
            </IconButton>
          )}
        </div>
      </div>
    </div>
  );
};

interface DropzoneProps {
  onFilesSelected?: (files: File[]) => void;
  uploadQueue?: UploadFileProgress[];
  isProcessing?: boolean;
  collectionId?: string;
  onUploadSuccess?: () => void;
  onUploadError?: () => void;
  onRetryFile?: (item: UploadFileProgress) => void;
  onRemoveFile?: (documentId: string) => void;
  onCancelFile?: (documentId: string) => void;
}

export const Dropzone: React.FC<DropzoneProps> = ({
  onFilesSelected,
  uploadQueue = [],
  isProcessing = false,
  collectionId,
  onUploadSuccess,
  onUploadError,
  onRetryFile,
  onRemoveFile,
  onCancelFile,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const filesMapRef = useRef<Map<string, File>>(new Map());
  const cancelledIdsRef = useRef<Set<string>>(new Set());
  const inputId = useId();
  const helperId = useId();

  const [isDragging, setIsDragging] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [localQueue, setLocalQueue] = useState<UploadFileProgress[]>([]);
  const [localProcessing, setLocalProcessing] = useState(false);

  const isControlledQueue = Array.isArray(uploadQueue) && uploadQueue.length > 0;
  const activeQueue = isControlledQueue ? uploadQueue : localQueue;
  const activeProcessing = Boolean(isProcessing || localProcessing);

  const processSingleLocalFile = async (file: File, documentId: string) => {
    cancelledIdsRef.current.delete(documentId);
    setLocalQueue((prev) =>
      prev.map((item) =>
        item.documentId === documentId
          ? {
              ...item,
              stage: 'reading',
              percent: 0,
              cancelled: false,
              recoverable: true,
              message: 'Reading pages...',
            }
          : item
      )
    );

    try {
      await processDocumentFile(file, file.name, {
        collectionId,
        userId: auth?.currentUser?.uid,
        onProgress: (progress: number, stepText: string) => {
          if (cancelledIdsRef.current.has(documentId)) return;
          const lower = (stepText || '').toLowerCase();
          const nextStage: ExtendedUploadStage =
            progress >= 100
              ? 'complete'
              : lower.includes('ocr') || lower.includes('scan')
              ? 'ocr'
              : lower.includes('upload')
              ? 'uploading'
              : progress > 60
              ? 'embedding'
              : progress > 30
              ? 'chunking'
              : 'reading';

          setLocalQueue((prev) =>
            prev.map((item) =>
              item.documentId === documentId
                ? {
                    ...item,
                    percent: progress,
                    message: stepText,
                    stage: nextStage,
                  }
                : item
            )
          );
        },
      });

      if (cancelledIdsRef.current.has(documentId)) return true;

      setLocalQueue((prev) =>
        prev.map((item) =>
          item.documentId === documentId
            ? {
                ...item,
                percent: 100,
                message: 'Ready for questions',
                stage: 'complete',
              }
            : item
        )
      );
      return true;
    } catch (err: any) {
      const msg = err?.message || 'Could not process this PDF.';
      setLocalQueue((prev) =>
        prev.map((item) =>
          item.documentId === documentId
            ? {
                ...item,
                percent: 0,
                message: msg,
                stage: 'error',
                recoverable: !isNonRecoverableMessage(msg),
              }
            : item
        )
      );
      return false;
    }
  };

  const handleStandaloneUpload = async (files: File[]) => {
    setLocalProcessing(true);

    const newItems: UploadFileProgress[] = files.map((f, index) => {
      const id = `doc_${Date.now()}_${index}_${Math.random().toString(36).substring(2, 7)}`;
      filesMapRef.current.set(id, f);
      return {
        documentId: id,
        fileName: f.name,
        stage: 'queued',
        percent: 0,
        message: 'Queued for reading...',
      };
    });

    setLocalQueue((prev) => [...prev, ...newItems]);

    let hadError = false;
    let succeededCount = 0;

    for (let i = 0; i < files.length; i++) {
      const targetItem = newItems[i];
      if (cancelledIdsRef.current.has(targetItem.documentId)) continue;
      const ok = await processSingleLocalFile(files[i], targetItem.documentId);
      if (ok) succeededCount += 1;
      else hadError = true;
    }

    setLocalProcessing(false);

    if (hadError && onUploadError) {
      onUploadError();
    }
    if (succeededCount > 0 && onUploadSuccess) {
      onUploadSuccess();
    }
  };

  const handleRetryLocal = async (item: UploadFileProgress) => {
    if (onRetryFile) {
      onRetryFile(item);
      return;
    }
    const file = filesMapRef.current.get(item.documentId);
    if (!file) {
      fileInputRef.current?.click();
      return;
    }
    setLocalProcessing(true);
    const ok = await processSingleLocalFile(file, item.documentId);
    setLocalProcessing(false);
    if (ok && onUploadSuccess) onUploadSuccess();
    if (!ok && onUploadError) onUploadError();
  };

  const handleRemoveLocal = (documentId: string) => {
    if (onRemoveFile) {
      onRemoveFile(documentId);
      return;
    }
    filesMapRef.current.delete(documentId);
    cancelledIdsRef.current.delete(documentId);
    setLocalQueue((prev) => prev.filter((item) => item.documentId !== documentId));
  };

  const handleCancelLocal = (documentId: string) => {
    if (onCancelFile) {
      onCancelFile(documentId);
      return;
    }
    cancelledIdsRef.current.add(documentId);
    setLocalQueue((prev) =>
      prev.map((item) =>
        item.documentId === documentId
          ? {
              ...item,
              cancelled: true,
              stage: 'cancelled',
              message: 'Cancelled before finishing',
            }
          : item
      )
    );
  };

  const validateAndPassFiles = (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setValidationError(null);

    const validFiles: File[] = [];
    const unsupportedNames: string[] = [];
    const oversizedNames: string[] = [];

    Array.from(fileList).forEach((file) => {
      const isPdf =
        file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
      if (!isPdf) {
        unsupportedNames.push(file.name);
        return;
      }
      if (file.size > MAX_FILE_SIZE_BYTES) {
        oversizedNames.push(file.name);
        return;
      }
      validFiles.push(file);
    });

    const issues: string[] = [];
    if (unsupportedNames.length > 0) {
      issues.push(
        `Unsupported file (${unsupportedNames.join(', ')}). Only PDF documents can be uploaded.`
      );
    }
    if (oversizedNames.length > 0) {
      issues.push(
        `Over 50 MB limit (${oversizedNames.join(', ')}). Split or compress the PDF before uploading.`
      );
    }
    if (issues.length > 0) {
      setValidationError(issues.join(' '));
    }

    if (validFiles.length > 0) {
      if (onFilesSelected) {
        onFilesSelected(validFiles);
      } else {
        void handleStandaloneUpload(validFiles);
      }
    }
  };

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (!activeProcessing) {
      setIsDragging(true);
    }
  };

  const handleDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    if (activeProcessing) return;
    validateAndPassFiles(e.dataTransfer.files);
  };

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    validateAndPassFiles(e.target.files);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const openFilePicker = () => {
    if (!activeProcessing) {
      fileInputRef.current?.click();
    }
  };

  return (
    <div className="space-y-4 mb-6">
      <div
        role="region"
        aria-label="Study desk PDF upload area"
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        className={`rounded-[8px] border-2 border-dashed transition-colors bg-[var(--surface)] ${
          isDragging
            ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
            : 'border-[var(--border-strong)] hover:border-[var(--accent)]'
        }`}
      >
        <input
          id={inputId}
          ref={fileInputRef}
          type="file"
          accept=".pdf,application/pdf"
          multiple
          onChange={handleFileInputChange}
          aria-describedby={helperId}
          aria-label="Choose PDF files"
          className="sr-only"
        />

        {/* Single focusable trigger button for the whole dropzone — zero nested interactive elements */}
        <button
          type="button"
          onClick={openFilePicker}
          disabled={activeProcessing}
          aria-describedby={helperId}
          className="w-full p-6 sm:p-8 text-center flex flex-col items-center justify-center gap-3 bg-transparent border-0 rounded-[6px] cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus)]"
        >
          <span className="w-11 h-11 rounded-[8px] bg-[var(--accent-soft)] text-[var(--accent-ink)] flex items-center justify-center border border-[color-mix(in_srgb,var(--accent)_28%,transparent)]">
            <Upload className="w-5 h-5" aria-hidden="true" />
          </span>

          <span className="space-y-1 block">
            <span className="block text-base font-semibold text-[var(--text)]">
              {isDragging ? 'Release to put PDFs on the desk' : 'Drop PDFs here'}
            </span>
            <span id={helperId} className="block text-xs text-[var(--text-muted)]">
              Up to 50 MB each · PDFs &amp; scanned PDFs
            </span>
          </span>

          <span className="inline-flex items-center justify-center min-h-[40px] px-4 py-2 rounded-[6px] border border-[var(--border-strong)] bg-[var(--surface-subtle)] text-sm font-semibold text-[var(--text)] mt-1">
            Choose files
          </span>
        </button>
      </div>

      {validationError && (
        <div
          role="alert"
          className="flex items-start gap-2.5 px-4 py-3 rounded-[8px] bg-[var(--danger-soft)] border border-[color-mix(in_srgb,var(--danger)_35%,transparent)] text-xs text-[var(--danger)] font-sans"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{validationError}</span>
        </div>
      )}

      {(activeQueue ?? []).length > 0 && (
        <section
          aria-live="polite"
          aria-label="Preparing files"
          className="bg-[var(--surface)] border border-[var(--border)] rounded-[8px] p-4 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-[var(--text)] font-sans">
              Preparing files ({activeQueue.length})
            </h2>
            {activeProcessing && (
              <span className="text-xs text-[var(--text-muted)]">
                You can browse other pages while files prepare.
              </span>
            )}
          </div>

          <div className="space-y-2.5">
            {activeQueue.map((item) => (
              <UploadFileRow
                key={item.documentId}
                item={item}
                onRetry={handleRetryLocal}
                onRemove={handleRemoveLocal}
                onCancel={handleCancelLocal}
                onChooseAnother={openFilePicker}
              />
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
