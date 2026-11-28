// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { DocumentLibrary } from '../../src/components/documents/DocumentLibrary.js';
import { ToastProvider } from '../../src/components/ui/Toast.js';
import { DocumentRecord, CollectionRecord } from '../../src/types/index.js';

export const mockDeleteDocument = vi.fn().mockResolvedValue(undefined);
export const mockDeleteCloudDocument = vi.fn().mockResolvedValue(true);
export const mockGetDocumentBlob = vi.fn().mockResolvedValue(null);
export const mockGetChunksByDocument = vi.fn().mockResolvedValue([]);

vi.mock('../../src/services/storage.js', () => ({
  deleteDocument: (id: string) => mockDeleteDocument(id),
  saveDocument: vi.fn(),
  saveChunks: vi.fn(),
  getChunksByDocument: (id: string) => mockGetChunksByDocument(id),
  getDocumentBlob: (id: string) => mockGetDocumentBlob(id),
  saveCollection: vi.fn(),
}));

vi.mock('../../src/services/cloudSync.js', () => ({
  deleteCloudDocument: (id: string) => mockDeleteCloudDocument(id),
  downloadDocumentFile: vi.fn().mockResolvedValue(true),
}));

export const mockRetryProcessDocument = vi.fn().mockResolvedValue(undefined);

vi.mock('../../src/services/docProcessor.js', () => ({
  retryProcessDocument: (id: string, cb?: any) => mockRetryProcessDocument(id, cb),
}));

vi.mock('../../src/lib/firebase.js', () => ({
  auth: { currentUser: null },
  isFirebaseConfigured: false,
}));

vi.mock('../../src/components/documents/Dropzone.js', () => ({
  Dropzone: () => <div data-testid="mock-dropzone">Dropzone Mock</div>,
}));

describe('DocumentLibrary Semantic Card & Action Interactions (tests/unit/documentLibraryInteraction.test.tsx)', () => {
  const sampleDocs: DocumentRecord[] = [
    {
      id: 'doc_1',
      name: 'Quantum Computing Overview.pdf',
      size: 1048576,
      pageCount: 5,
      status: 'Ready',
      uploadedAt: Date.now(),
      modelUsed: 'gemini-embedding-2-preview',
      hasExtractableText: true,
      extractedCharacters: 1200,
      avgCharactersPerPage: 240,
    },
    {
      id: 'doc_2',
      name: 'Machine Learning Survey.pdf',
      size: 2048576,
      pageCount: 12,
      status: 'Ready',
      uploadedAt: Date.now(),
      modelUsed: 'gemini-embedding-2-preview',
      hasExtractableText: true,
      extractedCharacters: 5000,
      avgCharactersPerPage: 416,
    },
    {
      id: 'doc_ocr',
      name: 'Scanned Archive.pdf',
      size: 524288,
      pageCount: 1,
      status: 'Ready',
      uploadedAt: Date.now(),
      modelUsed: 'gemini-embedding-2-preview',
      hasExtractableText: false,
      extractedCharacters: 15,
      avgCharactersPerPage: 15,
    },
  ];

  const sampleCollections: CollectionRecord[] = [];
  const mockRefresh = vi.fn();
  const mockOpenWorkspace = vi.fn();
  const mockOpenInReadingDesk = vi.fn();
  const mockDeleteDocCallback = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  const renderComponent = () => {
    return render(
      <ToastProvider>
        <DocumentLibrary
          documents={sampleDocs}
          collections={sampleCollections}
          onRefresh={mockRefresh}
          onOpenDocumentInWorkspace={mockOpenWorkspace}
          onOpenInReadingDesk={mockOpenInReadingDesk}
          onDeleteDocument={mockDeleteDocCallback}
        />
      </ToastProvider>
    );
  };

  it('1. renders flat semantic document cards without 3D flip containers or nested interactive divs', () => {
    renderComponent();

    const card = screen.getByTestId('doc-card-doc_1');
    expect(card.tagName).toBe('LI');
    expect(card.getAttribute('role')).toBeNull();
    expect(card.classList.contains('fl')).toBe(false);
    expect(card.classList.contains('reveal')).toBe(false);
    expect(within(card).getByText('Quantum Computing Overview')).toBeTruthy();
    expect(within(card).getByText('Ready')).toBeTruthy();
  });

  it('2. clicking delete opens confirmation modal and Cancel closes it without deleting', () => {
    renderComponent();

    const deleteBtn = screen.getByTestId('delete-btn-front-doc_1');
    fireEvent.click(deleteBtn);

    const dialog = screen.getByRole('dialog');
    expect(dialog).toBeTruthy();
    expect(within(dialog).getByRole('heading', { name: /Delete Document/i })).toBeTruthy();
    expect(within(dialog).getByText(/Quantum Computing Overview\.pdf/i)).toBeTruthy();

    fireEvent.click(screen.getByTestId('cancel-delete-btn'));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(mockDeleteDocument).not.toHaveBeenCalled();
    expect(mockDeleteDocCallback).not.toHaveBeenCalled();
  });

  it('3. confirming deletion calls deletion handlers once and refreshes library', async () => {
    renderComponent();

    fireEvent.click(screen.getByTestId('delete-btn-front-doc_1'));
    fireEvent.click(screen.getByTestId('confirm-delete-btn'));

    await waitFor(() => {
      expect(mockDeleteDocument).toHaveBeenCalledTimes(1);
      expect(mockDeleteDocument).toHaveBeenCalledWith('doc_1');
      expect(mockDeleteDocCallback).toHaveBeenCalledTimes(1);
      expect(mockDeleteDocCallback).toHaveBeenCalledWith('doc_1');
      expect(mockRefresh).toHaveBeenCalledTimes(1);
    });

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
  });

  it('4. clicking Run OCR triggers retryProcessDocument and prevents duplicate execution', async () => {
    let resolveJob: () => void = () => {};
    mockRetryProcessDocument.mockImplementationOnce(
      () => new Promise<void>((resolve) => { resolveJob = resolve; })
    );

    renderComponent();

    const ocrCard = screen.getByTestId('doc-card-doc_ocr');
    expect(within(ocrCard).getByText('Scan / OCR')).toBeTruthy();

    const runOcrBtn = screen.getByTestId('run-ocr-front-doc_ocr');
    fireEvent.click(runOcrBtn);
    expect(mockRetryProcessDocument).toHaveBeenCalledTimes(1);
    expect(mockRetryProcessDocument).toHaveBeenCalledWith('doc_ocr', expect.any(Function));

    // Immediate second click while running is ignored
    fireEvent.click(runOcrBtn);
    expect(mockRetryProcessDocument).toHaveBeenCalledTimes(1);

    resolveJob();
  });

  it('5. clicking Open PDF and Ask invoke their respective navigation callbacks', () => {
    renderComponent();

    const deskBtn = screen.getByTestId('open-desk-front-doc_1');
    fireEvent.click(deskBtn);
    expect(mockOpenInReadingDesk).toHaveBeenCalledTimes(1);
    expect(mockOpenInReadingDesk).toHaveBeenCalledWith('doc_1');

    const card = screen.getByTestId('doc-card-doc_1');
    const askBtn = within(card).getByRole('button', { name: /^Ask$/i });
    fireEvent.click(askBtn);
    expect(mockOpenWorkspace).toHaveBeenCalledTimes(1);
    expect(mockOpenWorkspace).toHaveBeenCalledWith('doc_1');
  });

  it('6. overflow menu opens and closes cleanly on Escape', () => {
    renderComponent();

    const moreBtn = screen.getByRole('button', {
      name: /More actions for Quantum Computing Overview\.pdf/i,
    });
    fireEvent.click(moreBtn);
    expect(screen.getByRole('menu')).toBeTruthy();

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('menu')).toBeNull();
  });
});
