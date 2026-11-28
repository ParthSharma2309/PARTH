// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { Dropzone, UploadFileRow } from '../../src/components/documents/Dropzone.tsx';

vi.mock('../../src/services/docProcessor.ts', () => ({
  processDocumentFile: vi.fn().mockResolvedValue({ id: 'test_doc_1' }),
}));

vi.mock('../../src/lib/firebase.ts', () => ({
  auth: { currentUser: { uid: 'test-user-123' } },
  isFirebaseConfigured: false,
}));

describe('Dropzone Component Unit Tests (tests/unit/dropzone.test.tsx)', () => {
  it('renders study-desk intake copy safely when no props are provided', () => {
    const { container } = render(<Dropzone />);
    expect(container).toBeDefined();
    expect(screen.getByText(/Drop PDFs here/i)).toBeDefined();
    expect(screen.getByText(/Up to 50 MB each · PDFs & scanned PDFs/i)).toBeDefined();
    expect(screen.getByRole('button', { name: /Choose files/i })).toBeDefined();
  });

  it('renders safely when uploadQueue is explicitly undefined', () => {
    const { container } = render(
      <Dropzone
        uploadQueue={undefined}
        isProcessing={undefined}
        onFilesSelected={undefined}
      />
    );
    expect(container).toBeDefined();
    expect(screen.queryByText(/Preparing files/i)).toBeNull();
  });

  it('triggers file input click when Choose files button is activated', () => {
    render(<Dropzone />);
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    const clickSpy = vi.spyOn(input, 'click');

    const chooseBtn = screen.getByRole('button', { name: /Choose files/i });
    fireEvent.click(chooseBtn);
    expect(clickSpy).toHaveBeenCalledTimes(1);
  });

  it('renders Preparing files queue with stage label and omits fabricated percentage without byte counts', () => {
    render(
      <Dropzone
        isProcessing
        uploadQueue={[
          {
            documentId: 'doc_1',
            fileName: 'Cognitive_Ch4.pdf',
            stage: 'chunking',
            percent: 45,
            message: 'Splitting pages...',
          },
        ]}
      />
    );

    expect(screen.getByText(/Preparing files \(1\)/i)).toBeDefined();
    expect(screen.getByText('Cognitive_Ch4.pdf')).toBeDefined();
    expect(screen.getByText('Preparing for questions')).toBeDefined();
    expect(screen.getByText('Splitting pages...')).toBeDefined();
    expect(screen.queryByText('45%')).toBeNull();
  });

  it('displays real byte percentage when loadedBytes and totalBytes are provided', () => {
    render(
      <UploadFileRow
        item={{
          documentId: 'doc_bytes',
          fileName: 'Lecture_Slides.pdf',
          stage: 'uploading',
          percent: 50,
          loadedBytes: 500,
          totalBytes: 1000,
          message: 'Uploading file...',
        }}
      />
    );

    expect(screen.getByText('Uploading')).toBeDefined();
    expect(screen.getByText('50%')).toBeDefined();
  });

  it('renders all 9 file lifecycle states accurately', () => {
    const states = [
      { id: 's1', stage: 'queued' as const, msg: 'Waiting in queue', expected: 'Queued' },
      { id: 's2', stage: 'uploading' as const, msg: 'Sending bytes', expected: 'Uploading' },
      { id: 's3', stage: 'reading' as const, msg: 'Extracting text', expected: 'Reading pages' },
      { id: 's4', stage: 'ocr' as const, msg: 'Recognizing scan', expected: 'Running OCR' },
      { id: 's5', stage: 'preparing' as const, msg: 'Building index', expected: 'Preparing for questions' },
      { id: 's6', stage: 'complete' as const, msg: 'Indexed', expected: 'Ready' },
      { id: 's7', stage: 'error' as const, msg: 'Network timeout', expected: 'Recoverable error', recoverable: true },
      { id: 's8', stage: 'error' as const, msg: 'Encrypted PDF cannot be read', expected: 'Nonrecoverable error', recoverable: false },
      { id: 's9', stage: 'cancelled' as const, msg: 'Stopped by user', expected: 'Cancelled', cancelled: true },
    ];

    render(
      <Dropzone
        uploadQueue={states.map((s) => ({
          documentId: s.id,
          fileName: `${s.id}.pdf`,
          stage: s.stage,
          percent: s.stage === 'complete' ? 100 : 0,
          message: s.msg,
          recoverable: s.recoverable,
          cancelled: s.cancelled,
        }))}
      />
    );

    for (const s of states) {
      expect(screen.getByText(s.expected)).toBeDefined();
    }
  });

  it('supports Cancel while preparing and Retry/Choose another/Remove on recoverable failure', () => {
    const onCancel = vi.fn();
    const onRetry = vi.fn();
    const onChooseAnother = vi.fn();
    const onRemove = vi.fn();

    const { rerender } = render(
      <UploadFileRow
        item={{
          documentId: 'doc_2',
          fileName: 'Syllabus.pdf',
          stage: 'reading',
          percent: 10,
          message: 'Reading pages...',
        }}
        onCancel={onCancel}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /Cancel/i }));
    expect(onCancel).toHaveBeenCalledWith('doc_2');

    rerender(
      <UploadFileRow
        item={{
          documentId: 'doc_2',
          fileName: 'Syllabus.pdf',
          stage: 'error',
          percent: 0,
          recoverable: true,
          message: 'Temporary upload interruption',
        }}
        onRetry={onRetry}
        onChooseAnother={onChooseAnother}
        onRemove={onRemove}
      />
    );

    expect(screen.getByText('Recoverable error')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: /Retry/i }));
    expect(onRetry).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: /Choose another/i }));
    expect(onChooseAnother).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: /Remove Syllabus\.pdf/i }));
    expect(onRemove).toHaveBeenCalledWith('doc_2');
  });

  it('preserves valid PDFs when a mixed batch contains an unsupported or oversized file', () => {
    const onFilesSelected = vi.fn();
    render(<Dropzone onFilesSelected={onFilesSelected} />);

    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    const validPdf = new File(['%PDF-1.4'], 'good.pdf', { type: 'application/pdf' });
    const textFile = new File(['hello'], 'notes.txt', { type: 'text/plain' });

    fireEvent.change(input, {
      target: { files: [validPdf, textFile] },
    });

    const alert = screen.getByRole('alert');
    expect(alert.textContent).toMatch(/Unsupported file \(notes\.txt\)\. Only PDF documents can be uploaded\./i);
    expect(onFilesSelected).toHaveBeenCalledWith([validPdf]);
  });
});
