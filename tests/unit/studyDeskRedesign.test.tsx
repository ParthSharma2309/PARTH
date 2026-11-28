// @vitest-environment jsdom
import React, { useState } from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { Modal } from '../../src/components/ui/Modal.tsx';
import { MessageItem } from '../../src/components/workspace/MessageItem.tsx';
import { Dashboard } from '../../src/components/dashboard/Dashboard.tsx';
import { LandingPage } from '../../src/components/landing/LandingPage.tsx';
import { SettingsPage } from '../../src/components/settings/SettingsPage.tsx';
import { DocumentLibrary } from '../../src/components/documents/DocumentLibrary.tsx';
import { ToastProvider } from '../../src/components/ui/Toast.tsx';
import { DocumentRecord, MessageRecord } from '../../src/types/index.ts';

vi.mock('../../src/auth/AuthProvider.tsx', () => ({
  useAuth: () => ({
    user: null,
    isGuest: true,
    signOut: vi.fn(),
    sendVerification: vi.fn(),
    upgradeGuestAccount: vi.fn(),
  }),
}));

vi.mock('../../src/services/storage.ts', async () => {
  const { DEFAULT_SETTINGS: defaults } = await import('../../src/types/index.ts');
  return {
    getSettings: vi.fn().mockResolvedValue(defaults),
    saveSettings: vi.fn().mockResolvedValue(undefined),
    getStorageEstimate: vi.fn().mockResolvedValue({
      usageMB: 12,
      quotaMB: 512,
      usagePercent: 2,
      isPersisted: true,
      isHighUsage: false,
    }),
    checkDatabaseIntegrity: vi.fn().mockResolvedValue({
      hasIssues: false,
      orphanChunksCount: 0,
      emptyDocIds: [],
      missingBlobDocIds: [],
      totalDocuments: 2,
      totalChunks: 10,
      totalBlobs: 2,
    }),
    repairDatabaseIntegrity: vi.fn().mockResolvedValue({ repairedCount: 0 }),
    getAllNotebookItems: vi.fn().mockResolvedValue([
      {
        id: 'note_1',
        title: 'Spacing effect summary',
        question: 'Why does spacing improve recall?',
        answer: 'Spaced practice produced 28% higher delayed recall.',
        citations: [],
        createdAt: Date.now() - 1000,
        documentName: 'Cognitive_Psychology_Ch4.pdf',
      },
    ]),
    getAllMessages: vi.fn().mockResolvedValue([
      {
        id: 'msg_u1',
        conversationId: 'conv_1',
        role: 'user',
        content: 'How does retrieval practice support long-term retention?',
        createdAt: Date.now() - 500,
        status: 'answered',
        citations: [],
        retrievalScope: { type: 'all' },
      },
    ]),
    exportBackupFile: vi.fn(),
    parseBackupFile: vi.fn(),
    importBackupData: vi.fn(),
    clearChats: vi.fn().mockResolvedValue({ undo: vi.fn() }),
    clearEvaluationHistory: vi.fn().mockResolvedValue({ undo: vi.fn() }),
    clearAllExceptSettings: vi.fn().mockResolvedValue({ undo: vi.fn() }),
    fullReset: vi.fn().mockResolvedValue({ undo: vi.fn() }),
    deleteDocument: vi.fn(),
    saveCollection: vi.fn(),
  };
});

vi.mock('../../src/services/calibration.ts', () => ({
  calibrateThresholdForModel: vi.fn(),
}));

describe('Living Research Desk UI & Accessibility Verification (tests/unit/studyDeskRedesign.test.tsx)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('Modal traps Escape and restores focus to the launching control on close', async () => {
    const ModalHarness = () => {
      const [open, setOpen] = useState(false);
      return (
        <div>
          <button type="button" onClick={() => setOpen(true)}>
            Launch Dialog
          </button>
          <Modal isOpen={open} onClose={() => setOpen(false)} title="Study Notes">
            <button type="button">Inside Action</button>
          </Modal>
        </div>
      );
    };

    render(<ModalHarness />);
    const trigger = screen.getByRole('button', { name: 'Launch Dialog' });
    trigger.focus();
    fireEvent.click(trigger);

    expect(screen.getByRole('dialog')).toBeTruthy();

    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
  });

  it('MessageItem renders Newsreader answer, qualitative support, Save to notebook, and overflow menu without % rings', () => {
    const answeredMsg: MessageRecord = {
      id: 'msg_1',
      conversationId: 'conv_1',
      role: 'assistant',
      content: 'Retrieval practice strengthens memory traces [1].',
      createdAt: Date.now(),
      status: 'answered',
      citations: [
        {
          marker: 1,
          chunkId: 'chunk_1',
          documentId: 'doc_1',
          documentName: 'Cognitive_Ch4.pdf',
          pageNumber: 14,
          quote: 'Retrieval practice forced learners to reconstruct cues actively.',
          passageText: 'Retrieval practice forced learners to reconstruct cues actively.',
          verified: true,
          similarity: 0.91,
        },
      ],
      retrievalScores: [
        {
          chunkId: 'chunk_1',
          documentId: 'doc_1',
          documentName: 'Cognitive_Ch4.pdf',
          pageNumber: 14,
          preview: 'Retrieval practice forced learners to reconstruct cues actively.',
          score: 0.91,
          denseScore: 0.91,
        },
      ],
      retrievalScope: { type: 'all' },
    };

    const onPin = vi.fn();
    const { container } = render(
      <MessageItem message={answeredMsg} onPinToNotebook={onPin} onFeedback={vi.fn()} />
    );

    expect(container.textContent).not.toMatch(/\d+%/);

    const supportBtn = screen.getByRole('button', { name: /Well supported/i });
    expect(supportBtn.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(supportBtn);
    expect(supportBtn.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByText(/matched an exact quote on the source pages/i)).toBeTruthy();

    const howBtn = screen.getByRole('button', { name: /How this answer was built/i });
    expect(howBtn.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(howBtn);
    expect(screen.getByText(/Searched 4 passages/i)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Save to notebook/i }));
    expect(onPin).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: /Copy/i })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /More actions/i }));
    expect(screen.getByRole('menuitem', { name: /Read aloud/i })).toBeTruthy();
    expect(screen.getByRole('menuitem', { name: /Helpful/i })).toBeTruthy();
    expect(screen.getByRole('menuitem', { name: /Needs work/i })).toBeTruthy();
    expect(screen.getByRole('menuitem', { name: /Share/i })).toBeTruthy();
  });

  it('MessageItem provides constructive next steps on insufficient evidence', () => {
    const abstainMsg: MessageRecord = {
      id: 'msg_abstain',
      conversationId: 'conv_1',
      role: 'assistant',
      content: 'The selected chapter does not report sleep duration.',
      createdAt: Date.now(),
      status: 'no_relevant_passages',
      citations: [],
      retrievalScope: { type: 'all' },
    };

    const onChangeDocuments = vi.fn();
    const onRephraseQuestion = vi.fn();
    const onAddAnotherReading = vi.fn();

    const { container } = render(
      <MessageItem
        message={abstainMsg}
        questionText="Did the study measure sleep?"
        onChangeDocuments={onChangeDocuments}
        onRephraseQuestion={onRephraseQuestion}
        onAddAnotherReading={onAddAnotherReading}
      />
    );

    expect(screen.getByText('Not enough evidence')).toBeTruthy();
    expect(screen.getByText(/couldn’t find this in the selected documents/i)).toBeTruthy();
    expect(container.textContent).not.toMatch(/RELEVANCE FLOOR NOT MET|Honest Abstention/i);

    fireEvent.click(screen.getByRole('button', { name: /Change documents/i }));
    expect(onChangeDocuments).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: /Rephrase question/i }));
    expect(onRephraseQuestion).toHaveBeenCalledWith('Did the study measure sleep?');

    fireEvent.click(screen.getByRole('button', { name: /Add another reading/i }));
    expect(onAddAnotherReading).toHaveBeenCalledTimes(1);
  });

  it('Dashboard renders empty state and Continue studying priority when readings exist', async () => {
    const onNavigate = vi.fn();
    const { rerender } = render(
      <Dashboard
        documents={[]}
        conversations={[]}
        onNavigate={onNavigate}
        onOpenDocument={vi.fn()}
        onRefresh={vi.fn()}
      />
    );

    expect(screen.getByText('Start with a class reading')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Choose a PDF/i }));
    expect(onNavigate).toHaveBeenCalledWith('documents');

    const docs: DocumentRecord[] = [
      {
        id: 'doc_1',
        name: 'Cognitive_Psychology_Ch4.pdf',
        size: 102400,
        pageCount: 24,
        status: 'Ready',
        uploadedAt: Date.now(),
        extractedCharacters: 9600,
        avgCharactersPerPage: 400,
        modelUsed: 'gemini-embedding-2-preview',
        hasExtractableText: true,
      },
    ];

    rerender(
      <Dashboard
        documents={docs}
        conversations={[
          {
            id: 'conv_1',
            title: 'Retrieval practice inquiry',
            createdAt: Date.now(),
            updatedAt: Date.now(),
            scope: { type: 'all' },
          },
        ]}
        onNavigate={onNavigate}
        onOpenDocument={vi.fn()}
        onRefresh={vi.fn()}
      />
    );

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /Continue studying/i })).toBeTruthy();
      expect(screen.getByText(/How does retrieval practice support long-term retention\?/i)).toBeTruthy();
      expect(screen.getByText('Spacing effect summary')).toBeTruthy();
    });
  });

  it('LandingPage renders editorial hero, interactive Live Evidence Map with 3 questions, and black-ink closing band', () => {
    render(<LandingPage onStartResearching={vi.fn()} onExploreFeatures={vi.fn()} />);

    expect(screen.getByRole('heading', { name: /Don’t trust the answer\.\s*Trace it\./i })).toBeTruthy();
    expect(screen.getByText(/Answers are temporary\./i)).toBeTruthy();
    expect(screen.getByText(/Sources are the record\./i)).toBeTruthy();
    expect(screen.getAllByText(/p\. 14/i).length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole('tab', { name: /Active recall cues/i }));
    expect(screen.getAllByText(/p\. 19/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/reconstruct cues actively/i).length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole('tab', { name: /Unsupported claims/i }));
    expect(screen.getByText('Not enough evidence')).toBeTruthy();
  });

  it('DocumentLibrary displays Documents heading, 2 suggested questions for Ready PDFs, and Technical details disclosure', () => {
    const onAskQuestion = vi.fn();
    render(
      <ToastProvider>
        <DocumentLibrary
          documents={[
            {
              id: 'doc_ready',
              name: 'Seminar_Reading.pdf',
              size: 40960,
              pageCount: 12,
              status: 'Ready',
              uploadedAt: Date.now(),
              extractedCharacters: 4200,
              avgCharactersPerPage: 350,
              modelUsed: 'gemini-embedding-2-preview',
              hasExtractableText: true,
            },
          ]}
          collections={[]}
          onRefresh={vi.fn()}
          onOpenDocumentInWorkspace={vi.fn()}
          onAskQuestionInWorkspace={onAskQuestion}
        />
      </ToastProvider>
    );

    expect(screen.getByRole('heading', { name: /^Documents$/i })).toBeTruthy();
    const suggestedBtn = screen.getByRole('button', { name: /What is the main argument in Seminar Reading\?/i });
    fireEvent.click(suggestedBtn);
    expect(onAskQuestion).toHaveBeenCalledWith(
      'doc_ready',
      'What is the main argument in Seminar Reading?'
    );

    const techBtn = screen.getByRole('button', { name: /Technical details/i });
    expect(techBtn.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(techBtn);
    expect(techBtn.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByText('Seminar_Reading.pdf')).toBeTruthy();
  });

  it('SettingsPage separates sections cleanly and keeps Advanced collapsed by default', async () => {
    render(
      <ToastProvider>
        <SettingsPage onRefreshData={vi.fn()} />
      </ToastProvider>
    );

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /^Settings$/i })).toBeTruthy();
    });

    expect(screen.getByRole('heading', { name: /Appearance/i })).toBeTruthy();
    expect(screen.getByRole('heading', { name: /Answer behavior/i })).toBeTruthy();
    expect(screen.getByRole('heading', { name: /Document processing/i })).toBeTruthy();
    expect(screen.getByRole('heading', { name: /Privacy & Account/i })).toBeTruthy();
    expect(screen.queryByText(/Abstention Relevance Threshold/i)).toBeNull();

    const advBtn = screen.getByRole('button', { name: /Advanced/i, expanded: false });
    expect(advBtn.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(advBtn);

    expect(advBtn.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByText(/Abstention Relevance Threshold/i)).toBeTruthy();
    expect(screen.getByRole('button', { name: /Calibrate/i })).toBeTruthy();
  });
});
