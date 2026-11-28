import React, { useState, useEffect, useRef, useMemo, useId, Suspense, lazy } from 'react';
import {
  Plus,
  MessageSquare,
  Trash2,
  Send,
  FileText,
  BookOpen,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  BookmarkPlus,
  ExternalLink,
  Search,
  ChevronLeft,
  ChevronRight,
  PanelLeft,
  Square,
  X,
} from 'lucide-react';
import {
  DocumentRecord,
  CollectionRecord,
  ConversationRecord,
  MessageRecord,
  Citation,
  RetrievalScope,
  NotebookItem,
  UserFeedback,
  DEFAULT_SETTINGS,
} from '../../types/index.ts';
import {
  getConversations,
  getMessagesByConversation,
  saveNotebookItem,
  updateMessageFeedback,
  getSettings,
} from '../../services/storage.ts';
import {
  fetchCloudConversations,
  fetchCloudMessages,
  saveCloudConversation,
  saveCloudMessage,
  deleteCloudConversation,
  loadDocumentBlob,
} from '../../services/cloudSync.ts';
import { runAnsweringPipeline } from '../../services/answering.ts';
import { auth } from '../../services/firebase.ts';
import { ScopeSelector } from './ScopeSelector.tsx';
import { MessageItem } from './MessageItem.tsx';
import { Toast, ToastType } from '../ui/Toast.tsx';
import { Button, IconButton } from '../ui/Button.tsx';
import { Modal } from '../ui/Modal.tsx';
import { StatusBadge } from '../ui/Badge.tsx';
import { AnswerSkeleton } from '../ui/Skeleton.tsx';

const PDFViewer = lazy(() =>
  import('../pdf/PDFViewer.tsx').then((m) => ({ default: m.PDFViewer }))
);

export interface WorkspaceProps {
  documents: DocumentRecord[];
  collections?: CollectionRecord[];
  initialDocumentId?: string | null;
  initialQuestion?: string | null;
  initialQuestionToken?: number;
  initialCitation?: Citation | null;
  openDeskOnLoad?: boolean;
  openDeskToken?: number;
  onNavigateToNotebook?: () => void;
  onNavigateToDocuments?: () => void;
}

const DEFAULT_PROMPT_SUGGESTIONS = [
  'Summarize the main argument and key findings',
  'What limitations or counterarguments are noted?',
  'List the key definitions and evidence cited',
  'Compare the main claims across sections',
];

function truncateAtWordBoundary(text: string, maxLen: number = 59): string {
  const normalized = text.replace(/\s+/g, ' ').trim();
  if (normalized.length <= maxLen) return normalized;
  const window = normalized.slice(0, maxLen + 1);
  const lastSpace = window.lastIndexOf(' ');
  const cutoff = lastSpace > Math.floor(maxLen * 0.4) ? lastSpace : maxLen;
  const trimmed = normalized.slice(0, cutoff).trimEnd().replace(/\.+$/, '');
  return `${trimmed}...`;
}

function collapseSpacedLetters(text: string): string {
  if (!text) return text;
  let result = text.replace(/\(\s*([A-Za-z](?:[ \t]+[A-Za-z])+)\s*\)/g, (_m, inner: string) =>
    `(${inner.replace(/[ \t]+/g, '')})`
  );
  result = result.replace(/\b([A-Za-z](?:[ \t]+[A-Za-z]){2,})\b/g, (match) =>
    match.replace(/[ \t]+/g, '')
  );
  if (/\b[A-Za-z](?:[ \t]+[A-Za-z]){2,}\b/.test(text)) {
    result = result.replace(/(^|\s{2,})([A-Za-z]) ([A-Za-z])(?=$|\s{2,}|[.,;:!?])/g, '$1$2$3');
  }
  return result;
}

function cleanDocumentName(name: string): string {
  return name.replace(/\.pdf$/i, '').replace(/_/g, ' ').replace(/\s+/g, ' ').trim() || name;
}

function renderPassageWithHighlight(passageText: string, quote: string): React.ReactNode {
  const cleanPassage = collapseSpacedLetters(passageText);
  const cleanQuote = collapseSpacedLetters(quote).trim();
  if (!cleanQuote) return cleanPassage;

  const idx = cleanPassage.toLowerCase().indexOf(cleanQuote.toLowerCase());
  if (idx === -1) {
    return (
      <>
        <mark className="evidence-highlight font-medium">&ldquo;{cleanQuote}&rdquo;</mark>{' '}
        <span className="text-[var(--text-muted)]">{cleanPassage}</span>
      </>
    );
  }

  const before = cleanPassage.slice(0, idx);
  const matched = cleanPassage.slice(idx, idx + cleanQuote.length);
  const after = cleanPassage.slice(idx + cleanQuote.length);

  return (
    <>
      {before}
      <mark className="evidence-highlight font-medium">{matched}</mark>
      {after}
    </>
  );
}

export const Workspace: React.FC<WorkspaceProps> = ({
  documents,
  collections = [],
  initialDocumentId,
  initialQuestion,
  initialQuestionToken,
  initialCitation,
  openDeskOnLoad,
  openDeskToken,
  onNavigateToNotebook,
  onNavigateToDocuments,
}) => {
  const [conversations, setConversations] = useState<ConversationRecord[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [messages, setMessages] = useState<MessageRecord[]>([]);
  const [scope, setScope] = useState<RetrievalScope>({ type: 'all' });

  const [inputQuery, setInputQuery] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [streamingText, setStreamingText] = useState<string>('');
  const [pipelineStage, setPipelineStage] = useState<string>('');
  const [discreteStatusAnnouncement, setDiscreteStatusAnnouncement] = useState<string>('');

  // Toggleable citation drawer & lazy PDF modal
  const [selectedCitation, setSelectedCitation] = useState<Citation | null>(null);
  const [isSourcesDrawerOpen, setIsSourcesDrawerOpen] = useState(false);
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const [activeDocId, setActiveDocId] = useState<string | null>(null);
  const [isReadingDeskOpen, setIsReadingDeskOpen] = useState(false);
  const [deskPdfBlob, setDeskPdfBlob] = useState<Blob | null>(null);
  const [isLoadingPdf, setIsLoadingPdf] = useState(false);

  const [toast, setToast] = useState<{
    message: string;
    type: ToastType;
  } | null>(null);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const composerInputRef = useRef<HTMLInputElement>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const streamingTextRef = useRef<string>('');
  const composerId = useId();

  const readyDocs = useMemo(
    () => documents.filter((d) => d.status === 'Ready'),
    [documents]
  );

  // Scoped document count for staged loading status
  const scopedDocCount = useMemo(() => {
    if (scope.type === 'all') return readyDocs.length;
    if (scope.type === 'collection') {
      return readyDocs.filter((d) => d.collectionId === scope.collectionId).length;
    }
    return scope.documentIds.length;
  }, [scope, readyDocs]);

  // Abort in-flight request on unmount
  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
    };
  }, []);

  // Active citations for prev/next & "Source X of Y" reopen control
  const activeMessageCitations = useMemo(() => {
    const lastWithCites = [...messages]
      .reverse()
      .find((m) => m.citations && m.citations.length > 0);
    if (!lastWithCites) return [];
    const seen = new Set<number>();
    return lastWithCites.citations.filter((c) => {
      if (seen.has(c.marker)) return false;
      seen.add(c.marker);
      return true;
    });
  }, [messages]);

  const activeCitationIndex = useMemo(() => {
    if (!selectedCitation || activeMessageCitations.length === 0) return 0;
    const idx = activeMessageCitations.findIndex(
      (c) =>
        c.marker === selectedCitation.marker &&
        c.documentId === selectedCitation.documentId &&
        c.pageNumber === selectedCitation.pageNumber
    );
    return idx >= 0 ? idx : 0;
  }, [selectedCitation, activeMessageCitations]);

  // Load conversations on mount
  useEffect(() => {
    let mounted = true;
    const loadConvs = async () => {
      try {
        const localConvs = await getConversations();
        let merged = localConvs;

        if (auth?.currentUser && !auth.currentUser.isAnonymous) {
          const cloudConvs = await fetchCloudConversations();
          if (cloudConvs) {
            const byId = new Map<string, ConversationRecord>();
            localConvs.forEach((c: ConversationRecord) => byId.set(c.id, c));
            cloudConvs.forEach((c: ConversationRecord) => byId.set(c.id, c));
            merged = Array.from(byId.values()).sort(
              (a, b) => b.updatedAt - a.updatedAt
            );
          }
        }

        if (!mounted) return;
        setConversations(merged);
        if (merged.length > 0 && !activeConvId) {
          setActiveConvId(merged[0].id);
          if (merged[0].scope) {
            setScope(merged[0].scope);
          }
        }
      } catch (err) {
        console.warn('Failed to load conversations in Workspace:', err);
      }
    };

    loadConvs();
    return () => {
      mounted = false;
    };
  }, []);

  // Load messages when activeConvId changes
  useEffect(() => {
    let mounted = true;
    if (!activeConvId) {
      setMessages([]);
      return;
    }

    const loadMsgs = async () => {
      try {
        const localMsgs = await getMessagesByConversation(activeConvId);
        let finalMsgs = localMsgs;

        if (auth?.currentUser && !auth.currentUser.isAnonymous) {
          const cloudMsgs = await fetchCloudMessages(activeConvId);
          if (cloudMsgs && cloudMsgs.length > 0) {
            const byId = new Map<string, MessageRecord>();
            localMsgs.forEach((m) => byId.set(m.id, m));
            cloudMsgs.forEach((m) => byId.set(m.id, m));
            finalMsgs = Array.from(byId.values()).sort(
              (a, b) => a.createdAt - b.createdAt
            );
          }
        }

        if (!mounted) return;
        setMessages(finalMsgs);

        const lastWithCites = [...finalMsgs]
          .reverse()
          .find((m) => m.citations && m.citations.length > 0);
        if (lastWithCites && lastWithCites.citations.length > 0) {
          setSelectedCitation(lastWithCites.citations[0]);
          setActiveDocId(lastWithCites.citations[0].documentId);
        }
      } catch (err) {
        console.warn('Failed to load messages for conversation:', err);
      }
    };

    loadMsgs();
    return () => {
      mounted = false;
    };
  }, [activeConvId]);

  useEffect(() => {
    if (initialDocumentId) {
      setActiveDocId(initialDocumentId);
      setScope({ type: 'selected', documentIds: [initialDocumentId] });
      if (openDeskOnLoad) {
        handleOpenReadingDesk(initialDocumentId);
      }
    }
  }, [initialDocumentId, openDeskOnLoad, openDeskToken]);

  useEffect(() => {
    if (initialQuestion && initialQuestion.trim()) {
      setInputQuery(initialQuestion.trim());
      requestAnimationFrame(() => composerInputRef.current?.focus());
    }
  }, [initialQuestion, initialQuestionToken]);

  useEffect(() => {
    if (initialCitation) {
      setSelectedCitation(initialCitation);
      setActiveDocId(initialCitation.documentId);
      setIsSourcesDrawerOpen(true);
      if (openDeskOnLoad) {
        handleOpenReadingDesk(initialCitation.documentId);
      }
    }
  }, [initialCitation, openDeskOnLoad, openDeskToken]);

  useEffect(() => {
    if (
      messagesEndRef.current &&
      typeof messagesEndRef.current.scrollIntoView === 'function'
    ) {
      messagesEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, streamingText]);

  const handleOpenReadingDesk = async (docId: string) => {
    setActiveDocId(docId);
    setIsReadingDeskOpen(true);
    setIsLoadingPdf(true);
    try {
      const blob = await loadDocumentBlob(docId);
      setDeskPdfBlob(blob);
    } catch (err) {
      console.warn('Failed to load PDF blob for Reading Desk:', err);
      setDeskPdfBlob(null);
    } finally {
      setIsLoadingPdf(false);
    }
  };

  const handleSelectCitation = (cite: Citation) => {
    setSelectedCitation(cite);
    setActiveDocId(cite.documentId);
    setIsSourcesDrawerOpen(true);
  };

  const handleStepCitation = (delta: number) => {
    if (activeMessageCitations.length === 0) return;
    const nextIdx =
      (activeCitationIndex + delta + activeMessageCitations.length) %
      activeMessageCitations.length;
    const nextCit = activeMessageCitations[nextIdx];
    if (nextCit) {
      handleSelectCitation(nextCit);
    }
  };

  const handleCancelGeneration = () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
      setDiscreteStatusAnnouncement('Stopped generating answer.');
    }
  };

  const handleNewConversation = async () => {
    abortControllerRef.current?.abort();
    const newConv: ConversationRecord = {
      id: `conv_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      title: 'New Conversation',
      createdAt: Date.now(),
      updatedAt: Date.now(),
      scope,
      userId: auth?.currentUser?.uid,
    };

    await saveCloudConversation(newConv).catch(() => {});
    setConversations((prev) => [newConv, ...prev]);
    setActiveConvId(newConv.id);
    setMessages([]);
    setSelectedCitation(null);
    setIsMobileSidebarOpen(false);
  };

  const handleDeleteConversation = async (
    convId: string,
    e: React.MouseEvent
  ) => {
    e.stopPropagation();
    await deleteCloudConversation(convId);
    const remaining = conversations.filter((c) => c.id !== convId);
    setConversations(remaining);
    if (activeConvId === convId) {
      setActiveConvId(remaining.length > 0 ? remaining[0].id : null);
    }
  };

  const handleSendMessage = async (questionOverride?: string) => {
    const query = (questionOverride ?? inputQuery).trim();
    if (!query || isGenerating) return;

    if (!questionOverride) {
      setInputQuery('');
    }

    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    let convId = activeConvId;
    let currentConv = conversations.find((c) => c.id === convId);

    if (!convId || !currentConv) {
      const created: ConversationRecord = {
        id: `conv_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        title: query.slice(0, 52),
        createdAt: Date.now(),
        updatedAt: Date.now(),
        scope,
        userId: auth?.currentUser?.uid,
      };
      convId = created.id;
      currentConv = created;
      await saveCloudConversation(created).catch(() => {});
      setConversations((prev) => [created, ...prev]);
      setActiveConvId(convId);
    } else if (
      currentConv.title === 'New Conversation' ||
      currentConv.title === 'New Research Inquiry' ||
      messages.length === 0
    ) {
      const updatedConv: ConversationRecord = {
        ...currentConv,
        title: query.slice(0, 52),
        updatedAt: Date.now(),
        scope,
      };
      await saveCloudConversation(updatedConv).catch(() => {});
      setConversations((prev) =>
        prev.map((c) => (c.id === convId ? updatedConv : c))
      );
    }

    const userMsg: MessageRecord = {
      id: `msg_u_${Date.now()}`,
      conversationId: convId,
      role: 'user',
      content: query,
      createdAt: Date.now(),
      status: 'answered',
      citations: [],
      retrievalScope: scope,
    };

    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    await saveCloudMessage(convId, userMsg).catch(() => {});

    setIsGenerating(true);
    setStreamingText('');
    streamingTextRef.current = '';
    const searchLabel = `Searching ${scopedDocCount} ${scopedDocCount === 1 ? 'document' : 'documents'}...`;
    setPipelineStage(searchLabel);
    setDiscreteStatusAnnouncement(searchLabel);

    const stageTimer = setTimeout(() => {
      if (!controller.signal.aborted && !streamingTextRef.current) {
        setPipelineStage('Reviewing passages and writing an answer...');
      }
    }, 1100);

    try {
      const settings = await getSettings().catch(() => DEFAULT_SETTINGS);
      const output = await runAnsweringPipeline({
        conversationId: convId,
        userQuestion: query,
        history: messages,
        scope,
        settings,
        availableDocs: documents,
        abortSignal: controller.signal,
        onStreamToken: (token: string) => {
          streamingTextRef.current += token;
          setStreamingText(streamingTextRef.current);
        },
      });

      if (controller.signal.aborted) {
        const partial = streamingTextRef.current.trim();
        if (partial) {
          const cancelledMsg: MessageRecord = {
            id: `msg_stop_${Date.now()}`,
            conversationId: convId,
            role: 'assistant',
            content: partial,
            errorMessage: 'Generation stopped before finishing.',
            createdAt: Date.now(),
            status: 'error',
            citations: [],
            retrievalScope: scope,
          };
          setMessages((prev) => [...prev, cancelledMsg]);
        }
        return;
      }

      const assistantMsg: MessageRecord = {
        id: `msg_a_${Date.now()}`,
        conversationId: convId,
        role: 'assistant',
        content: output.answerText,
        createdAt: Date.now(),
        status: output.status,
        citations: output.citations,
        retrievalScope: scope,
        followupSuggestions: output.followupSuggestions,
        latencyMs: output.latencyMs,
      };

      setMessages((prev) => [...prev, assistantMsg]);
      await saveCloudMessage(convId, assistantMsg).catch(() => {});

      if (output.citations.length > 0) {
        setSelectedCitation(output.citations[0]);
        setActiveDocId(output.citations[0].documentId);
      }

      if (output.status === 'no_relevant_passages' || output.status === 'insufficient_evidence') {
        setDiscreteStatusAnnouncement('Could not find enough evidence in selected documents.');
      } else if (output.status === 'error') {
        setDiscreteStatusAnnouncement('Could not finish answer.');
      } else {
        setDiscreteStatusAnnouncement(
          output.citations.length > 0
            ? `Answer ready with ${output.citations.length} source citations.`
            : 'Answer ready.'
        );
      }
    } catch (err: any) {
      const partial = streamingTextRef.current.trim();
      const wasAborted = err?.name === 'AbortError' || controller.signal.aborted;
      const errMsg: MessageRecord = {
        id: `msg_err_${Date.now()}`,
        conversationId: convId,
        role: 'assistant',
        content: partial || err?.message || 'Something interrupted this answer. Please try again.',
        errorMessage: wasAborted
          ? 'Stopped generating answer.'
          : err?.message || 'Something interrupted this answer. Please try again.',
        createdAt: Date.now(),
        status: 'error',
        citations: [],
        retrievalScope: scope,
      };
      setMessages((prev) => [...prev, errMsg]);
      setDiscreteStatusAnnouncement(wasAborted ? 'Stopped generating answer.' : 'Could not finish answer.');
    } finally {
      clearTimeout(stageTimer);
      abortControllerRef.current = null;
      setIsGenerating(false);
      setStreamingText('');
      streamingTextRef.current = '';
      setPipelineStage('');
    }
  };

  const handlePinToNotebook = async (
    msg: MessageRecord,
    questionText?: string
  ) => {
    const firstCite = msg.citations?.[0];
    const item: NotebookItem = {
      id: `note_${Date.now()}`,
      title: truncateAtWordBoundary(questionText || msg.content, 59),
      question: questionText || 'Saved Workspace Answer',
      answer: msg.content,
      citations: msg.citations || [],
      createdAt: Date.now(),
      documentName: firstCite?.documentName || 'Your documents',
      documentId: firstCite?.documentId,
      tags: ['workspace', 'grounded'],
    };

    await saveNotebookItem(item);
    setToast({
      message: 'Saved answer and citations to Notebook',
      type: 'success',
    });
  };

  const handleFeedback = async (msgId: string, rating: 'up' | 'down') => {
    const feedbackVal: UserFeedback =
      rating === 'up' ? 'helpful' : 'incorrect';
    await updateMessageFeedback(msgId, feedbackVal);
    setMessages((prev) =>
      prev.map((m) => (m.id === msgId ? { ...m, feedback: feedbackVal } : m))
    );
  };

  const inspectedDocument = useMemo(() => {
    const targetId = selectedCitation?.documentId || activeDocId;
    return (
      documents.find((d) => d.id === targetId) ||
      readyDocs[0] ||
      documents[0] ||
      null
    );
  }, [documents, readyDocs, selectedCitation, activeDocId]);

  const promptSuggestions = useMemo(() => {
    if (
      inspectedDocument?.suggestedQuestions &&
      inspectedDocument.suggestedQuestions.length > 0
    ) {
      return inspectedDocument.suggestedQuestions.slice(0, 4);
    }
    return DEFAULT_PROMPT_SUGGESTIONS;
  }, [inspectedDocument]);

  return (
    <div className={`ws-shell ${isSourcesDrawerOpen ? 'has-drawer' : ''}`}>
      {/* Polite status announcer for discrete pipeline state transitions (never streaming tokens) */}
      <div className="sr-only" aria-live="polite">
        {discreteStatusAnnouncement}
      </div>

      {/* LEFT PANEL: Study Trail (Documents & Conversation Threads) */}
      <aside
        id="documents-section"
        tabIndex={-1}
        className={`ws-sidebar focus:outline-hidden ${isMobileSidebarOpen ? 'drawer-open' : ''}`}
        aria-label="Study trail: documents and conversation threads"
      >
        <div className="flex items-center justify-between gap-2 min-[900px]:hidden pb-2 border-b border-[var(--border)]">
          <span className="text-xs font-semibold text-[var(--text-muted)]">
            Study trail
          </span>
          <IconButton
            aria-label="Close study trail drawer"
            size="sm"
            onClick={() => setIsMobileSidebarOpen(false)}
          >
            <X size={16} />
          </IconButton>
        </div>

        <Button
          variant="primary"
          size="md"
          onClick={handleNewConversation}
          leftIcon={<Plus size={16} />}
          className="w-full justify-center"
        >
          New conversation
        </Button>

        {/* Your Documents List */}
        <div>
          <h2 className="font-sans text-xs font-semibold text-[var(--text-muted)] mb-2 px-1">
            Your documents ({readyDocs.length})
          </h2>

          {readyDocs.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)] px-2 py-2">
              No ready PDFs yet. Upload a file in Documents.
            </p>
          ) : (
            <ul className="space-y-1 max-h-44 overflow-y-auto pr-0.5">
              {readyDocs.map((doc) => {
                const isFocused =
                  (scope.type === 'selected' && scope.documentIds.includes(doc.id)) ||
                  inspectedDocument?.id === doc.id;
                return (
                  <li
                    key={doc.id}
                    className={`group flex items-center gap-1 rounded-[6px] border transition-colors ${
                      isFocused
                        ? 'bg-[var(--accent-soft)] border-[var(--accent)]'
                        : 'border-transparent hover:bg-[var(--surface-subtle)]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setActiveDocId(doc.id);
                        setScope({ type: 'selected', documentIds: [doc.id] });
                        setIsMobileSidebarOpen(false);
                      }}
                      className="flex-1 min-w-0 min-h-[40px] flex items-center gap-2 px-2.5 py-1.5 text-left cursor-pointer focus-visible:outline-2 focus-visible:outline-[var(--focus)] rounded-[6px]"
                    >
                      <span
                        className={`w-2 h-2 rounded-full shrink-0 ${
                          isFocused ? 'bg-[var(--accent)]' : 'bg-[var(--success)]'
                        }`}
                        aria-hidden="true"
                      />
                      <span className="flex-1 min-w-0">
                        <span
                          className="block truncate text-xs font-semibold text-[var(--text)]"
                          title={doc.name}
                        >
                          {cleanDocumentName(doc.name)}
                        </span>
                        <span className="block text-[11px] font-mono text-[var(--text-muted)] tabular-nums">
                          {doc.pageCount} {doc.pageCount === 1 ? 'page' : 'pages'}
                        </span>
                      </span>
                    </button>

                    <IconButton
                      variant="ghost"
                      size="sm"
                      aria-label={`Open ${doc.name} PDF`}
                      onClick={() => handleOpenReadingDesk(doc.id)}
                      className="row-actions shrink-0"
                    >
                      <BookOpen size={14} />
                    </IconButton>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* Conversation Threads */}
        <div className="flex-1 flex flex-col min-h-0">
          <h2 className="font-sans text-xs font-semibold text-[var(--text-muted)] mb-2 px-1">
            History ({conversations.length})
          </h2>

          <div className="flex-1 overflow-y-auto space-y-1 pr-0.5">
            {conversations.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)] px-2 py-2">
                Ask a question below to start a thread.
              </p>
            ) : (
              <ul>
                {conversations.map((conv) => {
                  const isActive = conv.id === activeConvId;
                  return (
                    <li
                      key={conv.id}
                      className={`group flex items-center gap-1 rounded-[6px] border transition-colors ${
                        isActive
                          ? 'bg-[var(--accent-soft)] border-[var(--accent)]'
                          : 'border-transparent hover:bg-[var(--surface-subtle)]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          abortControllerRef.current?.abort();
                          setActiveConvId(conv.id);
                          if (conv.scope) setScope(conv.scope);
                          setIsMobileSidebarOpen(false);
                        }}
                        className="flex-1 min-w-0 min-h-[40px] flex items-center gap-2 px-2.5 py-1.5 text-left text-xs font-medium text-[var(--text)] cursor-pointer focus-visible:outline-2 focus-visible:outline-[var(--focus)] rounded-[6px]"
                      >
                        <MessageSquare
                          size={14}
                          className="text-[var(--accent-ink)] shrink-0"
                          aria-hidden="true"
                        />
                        <span className="truncate">{conv.title}</span>
                      </button>

                      <IconButton
                        variant="danger"
                        size="sm"
                        aria-label={`Delete ${conv.title}`}
                        onClick={(e) => handleDeleteConversation(conv.id, e)}
                        className="row-actions shrink-0"
                      >
                        <Trash2 size={14} />
                      </IconButton>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      </aside>

      {/* CENTER PANEL: Answers & Question Composer */}
      <section
        id="answer-section"
        tabIndex={-1}
        aria-label="Answers and questions"
        className="ws-main bg-[var(--surface)] border border-[var(--border)] rounded-[8px] px-3 sm:px-5 py-3 flex flex-col focus:outline-hidden"
      >
        {/* Header Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[var(--border)] shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Button
              variant="secondary"
              size="sm"
              className="min-[900px]:hidden"
              onClick={() => setIsMobileSidebarOpen(true)}
              leftIcon={<PanelLeft size={14} />}
            >
              Study trail
            </Button>
            <h1 className="font-sans text-sm font-semibold text-[var(--text)] truncate">
              Answers
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {activeMessageCitations.length > 0 ? (
              <Button
                variant={isSourcesDrawerOpen ? 'primary' : 'secondary'}
                size="sm"
                aria-expanded={isSourcesDrawerOpen}
                onClick={() => {
                  if (!selectedCitation && activeMessageCitations[0]) {
                    setSelectedCitation(activeMessageCitations[0]);
                  }
                  setIsSourcesDrawerOpen((prev) => !prev);
                }}
              >
                Source {activeCitationIndex + 1} of {activeMessageCitations.length}
              </Button>
            ) : inspectedDocument ? (
              <Button
                variant={isSourcesDrawerOpen ? 'primary' : 'secondary'}
                size="sm"
                aria-expanded={isSourcesDrawerOpen}
                onClick={() => setIsSourcesDrawerOpen((prev) => !prev)}
              >
                Sources
              </Button>
            ) : null}

            <ScopeSelector
              documents={documents}
              collections={collections}
              scope={scope}
              onChangeScope={setScope}
            />
          </div>
        </div>

        {/* Message Stream */}
        <div className="ws-messages">
          {messages.length === 0 && !isGenerating ? (
            <div className="my-auto py-10 px-2 text-center max-w-xl mx-auto space-y-5">
              <div className="space-y-2">
                <h2 className="font-display text-2xl font-medium text-[var(--text)]">
                  Ask your documents
                </h2>
                <p className="text-sm text-[var(--text-muted)] leading-relaxed">
                  Every answer comes from passages in your uploaded PDFs with clickable{' '}
                  <span className="font-mono text-[var(--accent-ink)] font-semibold">[1] p.X</span>{' '}
                  citations so you can inspect the page.
                </p>
              </div>

              <div className="flex flex-wrap justify-center gap-2 pt-2">
                {promptSuggestions.map((prompt, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => handleSendMessage(prompt)}
                    className="min-h-[40px] px-3.5 py-2 rounded-[6px] bg-[var(--surface-subtle)] hover:bg-[var(--surface)] border border-[var(--border)] hover:border-[var(--border-strong)] text-xs font-medium text-[var(--text)] transition-colors cursor-pointer"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="py-3">
              {messages.map((msg, idx) => {
                const prevMsg = idx > 0 ? messages[idx - 1] : undefined;
                const questionText =
                  msg.role === 'assistant' && prevMsg?.role === 'user'
                    ? prevMsg.content
                    : undefined;

                return (
                  <MessageItem
                    key={msg.id}
                    message={msg}
                    questionText={questionText}
                    isLast={idx === messages.length - 1}
                    onCitationClick={handleSelectCitation}
                    onSelectCitation={handleSelectCitation}
                    activeCitationMarker={selectedCitation?.marker ?? null}
                    onRetry={questionText ? () => handleSendMessage(questionText) : undefined}
                    onChangeDocuments={() => setIsMobileSidebarOpen(true)}
                    onRephraseQuestion={(q) => {
                      if (q) setInputQuery(q);
                      composerInputRef.current?.focus();
                    }}
                    onAddAnotherReading={onNavigateToDocuments}
                    onPinToNotebook={handlePinToNotebook}
                    onFeedback={handleFeedback}
                    onFollowUpClick={(q: string) => handleSendMessage(q)}
                  />
                );
              })}

              {isGenerating && (
                <div className="py-2 space-y-3">
                  {streamingText ? (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2 text-xs text-[var(--text-muted)]">
                        <span className="inline-flex items-center gap-2 font-mono">
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--accent-ink)]" aria-hidden="true" />
                          <span>Writing an answer...</span>
                        </span>
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={handleCancelGeneration}
                          leftIcon={<Square size={12} />}
                        >
                          Cancel
                        </Button>
                      </div>
                      <div className="ai-answer whitespace-pre-wrap">{streamingText}</div>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      <AnswerSkeleton stageLabel={pipelineStage || 'Searching your documents...'} />
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={handleCancelGeneration}
                        leftIcon={<Square size={12} />}
                      >
                        Cancel
                      </Button>
                    </div>
                  )}
                </div>
              )}
              <div ref={messagesEndRef} />
            </div>
          )}
        </div>

        {/* Bottom Question Composer (320px safe) */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSendMessage();
          }}
          className="pt-3 border-t border-[var(--border)] flex flex-wrap sm:flex-nowrap items-center gap-2 shrink-0"
        >
          <label htmlFor={composerId} className="sr-only">
            Ask a question about your documents
          </label>
          <div className="relative flex-1 min-w-0 w-full">
            <Search
              size={15}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)] pointer-events-none"
              aria-hidden="true"
            />
            <input
              id={composerId}
              ref={composerInputRef}
              type="text"
              value={inputQuery}
              onChange={(e) => setInputQuery(e.target.value)}
              disabled={isGenerating}
              placeholder={
                readyDocs.length === 0
                  ? 'Upload a PDF in Documents to ask questions...'
                  : 'Ask a question...'
              }
              className="w-full min-h-[44px] pl-9 pr-3.5 py-2 rounded-[6px] border border-[var(--border-strong)] bg-[var(--canvas)] text-sm text-[var(--text)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus-visible:outline-2 focus-visible:outline-[var(--focus)] disabled:opacity-60"
            />
          </div>

          {isGenerating ? (
            <Button
              type="button"
              variant="secondary"
              size="md"
              onClick={handleCancelGeneration}
              leftIcon={<Square size={13} />}
              className="w-full sm:w-auto"
            >
              Cancel
            </Button>
          ) : (
            <Button
              type="submit"
              variant="primary"
              size="md"
              disabled={!inputQuery.trim()}
              leftIcon={<Send size={14} />}
              className="w-full sm:w-auto"
            >
              Ask
            </Button>
          )}
        </form>
      </section>

      {/* RIGHT PANEL: Source Evidence Drawer (360-420px desktop, mobile bottom sheet <900px) */}
      {isSourcesDrawerOpen && (
        <aside
          id="sources-section"
          tabIndex={-1}
          aria-label="Source evidence drawer"
          className="ws-drawer focus:outline-hidden"
        >
          <div className="px-4 py-3 border-b border-[var(--border)] flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <FileText size={16} className="text-[var(--text-muted)] shrink-0" aria-hidden="true" />
              <h2 className="font-sans text-sm font-semibold text-[var(--text)] truncate">
                Source evidence
              </h2>
              {activeMessageCitations.length > 0 && (
                <span className="mono text-xs shrink-0">
                  Source {activeCitationIndex + 1} of {activeMessageCitations.length}
                </span>
              )}
            </div>

            <div className="flex items-center gap-1 shrink-0">
              {activeMessageCitations.length > 1 && (
                <>
                  <IconButton
                    variant="ghost"
                    size="sm"
                    aria-label="Previous source"
                    onClick={() => handleStepCitation(-1)}
                  >
                    <ChevronLeft size={16} />
                  </IconButton>
                  <IconButton
                    variant="ghost"
                    size="sm"
                    aria-label="Next source"
                    onClick={() => handleStepCitation(1)}
                  >
                    <ChevronRight size={16} />
                  </IconButton>
                </>
              )}
              <IconButton
                variant="ghost"
                size="sm"
                aria-label="Close sources drawer"
                onClick={() => setIsSourcesDrawerOpen(false)}
              >
                <X size={16} />
              </IconButton>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            {selectedCitation ? (
              <div className="space-y-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2 font-mono text-xs font-semibold text-[var(--accent-ink)]">
                    <span className="cit-chip !m-0 is-active">{selectedCitation.marker}</span>
                    <span>Page {selectedCitation.pageNumber}</span>
                  </span>

                  <StatusBadge
                    status={selectedCitation.verified ? 'Verified' : 'Unverified'}
                    size="sm"
                  />
                </div>

                {/* Realistic Page Preview Card with Highlighted Target Passage */}
                <div className="rounded-[8px] border border-[var(--border-strong)] bg-[var(--canvas)] p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2 pb-2 border-b border-[var(--border)]">
                    <span
                      className="text-xs font-semibold text-[var(--text)] truncate"
                      title={selectedCitation.documentName}
                    >
                      {cleanDocumentName(selectedCitation.documentName)}
                    </span>
                    <span className="mono text-[11px] shrink-0">
                      p. {selectedCitation.pageNumber}
                    </span>
                  </div>

                  <p
                    className="text-sm leading-[1.7] text-[var(--text)] break-words"
                    style={{ fontFamily: 'var(--font-display)' }}
                  >
                    {renderPassageWithHighlight(
                      selectedCitation.passageText || selectedCitation.quote,
                      selectedCitation.quote
                    )}
                  </p>
                </div>

                <p className="text-xs text-[var(--text-muted)] leading-relaxed">
                  {selectedCitation.verified
                    ? 'Quote verified against extracted page text.'
                    : 'Passage matched semantically; inspect the full page to confirm exact phrasing.'}
                </p>

                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => handleOpenReadingDesk(selectedCitation.documentId)}
                  leftIcon={<BookOpen size={14} />}
                  className="w-full justify-center"
                >
                  Open full PDF (Page {selectedCitation.pageNumber})
                </Button>
              </div>
            ) : inspectedDocument ? (
              <div className="p-4 rounded-[8px] bg-[var(--surface-subtle)] border border-[var(--border)] space-y-3">
                <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
                  <span className="font-semibold">Selected document</span>
                  <span className="mono">
                    {inspectedDocument.pageCount}{' '}
                    {inspectedDocument.pageCount === 1 ? 'page' : 'pages'}
                  </span>
                </div>
                <h3 className="font-semibold text-sm text-[var(--text)] break-words">
                  {cleanDocumentName(inspectedDocument.name)}
                </h3>
                <p className="text-xs text-[var(--text-muted)] leading-relaxed">
                  {inspectedDocument.summary ||
                    'Click any inline citation badge [1] in an answer to inspect the exact quoted passage and page context.'}
                </p>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => handleOpenReadingDesk(inspectedDocument.id)}
                  leftIcon={<BookOpen size={14} />}
                  className="w-full justify-center"
                >
                  Open full PDF
                </Button>
              </div>
            ) : (
              <div className="py-10 px-3 text-center space-y-2">
                <CheckCircle2
                  size={24}
                  className="text-[var(--text-muted)] mx-auto"
                  aria-hidden="true"
                />
                <p className="text-xs font-semibold text-[var(--text)]">
                  No source selected
                </p>
                <p className="text-xs text-[var(--text-muted)] leading-relaxed">
                  Click any numbered citation in an answer to inspect the quoted passage here.
                </p>
              </div>
            )}
          </div>

          {onNavigateToNotebook && (
            <div className="p-4 border-t border-[var(--border)] shrink-0">
              <Button
                variant="secondary"
                size="sm"
                onClick={onNavigateToNotebook}
                leftIcon={<BookmarkPlus size={14} />}
                rightIcon={<ExternalLink size={12} />}
                className="w-full justify-between"
              >
                Open Notebook
              </Button>
            </div>
          )}
        </aside>
      )}

      {/* Lazy-Loaded PDF Viewer inside Accessible Modal */}
      <Modal
        isOpen={Boolean(isReadingDeskOpen && inspectedDocument)}
        onClose={() => setIsReadingDeskOpen(false)}
        title={inspectedDocument ? cleanDocumentName(inspectedDocument.name) : 'PDF Viewer'}
        maxWidth="full"
        hideHeader
        noPadding
      >
        {inspectedDocument && (
          isLoadingPdf ? (
            <div className="flex-1 flex flex-col items-center justify-center gap-3 text-[var(--text-muted)] p-8">
              <Loader2 className="w-7 h-7 animate-spin text-[var(--accent-ink)]" aria-hidden="true" />
              <span className="text-xs font-mono">Loading PDF pages...</span>
            </div>
          ) : deskPdfBlob ? (
            <Suspense
              fallback={
                <div className="flex-1 flex flex-col items-center justify-center gap-3 text-[var(--text-muted)] p-8">
                  <Loader2 className="w-7 h-7 animate-spin text-[var(--accent-ink)]" aria-hidden="true" />
                  <span className="text-xs font-mono">Opening PDF viewer...</span>
                </div>
              }
            >
              <PDFViewer
                blob={deskPdfBlob}
                documentName={inspectedDocument.name}
                activeCitation={selectedCitation}
                initialPage={selectedCitation?.pageNumber || 1}
                onCloseDesk={() => setIsReadingDeskOpen(false)}
              />
            </Suspense>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center gap-3 p-8 text-center">
              <AlertTriangle size={28} className="text-[var(--warning)]" aria-hidden="true" />
              <h3 className="font-semibold text-base text-[var(--text)]">
                PDF File Not Available Offline
              </h3>
              <p className="text-xs text-[var(--text-muted)] max-w-md">
                Text passages for &ldquo;{cleanDocumentName(inspectedDocument.name)}&rdquo; are
                ready for questions, but the raw PDF file could not be loaded on this device.
              </p>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setIsReadingDeskOpen(false)}
                leftIcon={<X size={14} />}
              >
                Close viewer
              </Button>
            </div>
          )
        )}
      </Modal>

      {toast && (
        <Toast
          message={toast.message}
          type={toast.type}
          onClose={() => setToast(null)}
        />
      )}
    </div>
  );
};
