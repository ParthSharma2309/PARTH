import React, { useState, useEffect } from 'react';
import {
  Search,
  MessageSquare,
  ExternalLink,
  Copy,
  Check,
  Download,
  AlertTriangle,
  ChevronRight,
  Filter,
} from 'lucide-react';
import {
  MessageRecord,
  ConversationRecord,
  Citation,
  DocumentRecord,
} from '../../types/index.ts';
import {
  getAllMessages,
  getAllConversations,
} from '../../services/storage.ts';
import { SafeMarkdown } from '../ui/SafeMarkdown.tsx';
import { Button } from '../ui/Button.tsx';
import { Input, Select } from '../ui/Input.tsx';
import { Modal } from '../ui/Modal.tsx';

interface PreviousAnswersArchiveModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectAnswer: (
    conversationId: string,
    messageId: string,
    citation?: Citation
  ) => void;
  currentConversationId?: string | null;
  documents: DocumentRecord[];
}

interface AnswerEntry {
  assistantMessage: MessageRecord;
  userMessage?: MessageRecord;
  conversation?: ConversationRecord;
}

export const PreviousAnswersArchiveModal: React.FC<
  PreviousAnswersArchiveModalProps
> = ({
  isOpen,
  onClose,
  onSelectAnswer,
  currentConversationId,
}) => {
  const [loading, setLoading] = useState<boolean>(true);
  const [answers, setAnswers] = useState<AnswerEntry[]>([]);
  const [conversations, setConversations] = useState<ConversationRecord[]>([]);
  const [selectedConversationId, setSelectedConversationId] =
    useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedAnswerId, setSelectedAnswerId] = useState<string | null>(null);
  const [copyStatus, setCopyStatus] = useState<boolean>(false);

  useEffect(() => {
    if (isOpen) {
      loadArchiveData();
    }
  }, [isOpen]);

  const loadArchiveData = async () => {
    setLoading(true);
    try {
      const [allMsgs, allConvs] = await Promise.all([
        getAllMessages(),
        getAllConversations(),
      ]);

      const convMap = new Map<string, ConversationRecord>();
      allConvs.forEach((c: ConversationRecord) => convMap.set(c.id, c));
      setConversations(allConvs);

      const pairedAnswers: AnswerEntry[] = [];
      const msgsByConv = new Map<string, MessageRecord[]>();

      allMsgs.forEach((m: MessageRecord) => {
        const arr = msgsByConv.get(m.conversationId) || [];
        arr.push(m);
        msgsByConv.set(m.conversationId, arr);
      });

      msgsByConv.forEach((convMsgs, convId) => {
        const sorted = [...convMsgs].sort((a, b) => a.createdAt - b.createdAt);
        let lastUserMsg: MessageRecord | undefined;

        for (const msg of sorted) {
          if (msg.role === 'user') {
            lastUserMsg = msg;
          } else if (msg.role === 'assistant') {
            pairedAnswers.push({
              assistantMessage: msg,
              userMessage: lastUserMsg,
              conversation: convMap.get(convId),
            });
          }
        }
      });

      pairedAnswers.sort(
        (a, b) => b.assistantMessage.createdAt - a.assistantMessage.createdAt
      );

      setAnswers(pairedAnswers);
      if (pairedAnswers.length > 0 && !selectedAnswerId) {
        setSelectedAnswerId(pairedAnswers[0].assistantMessage.id);
      }
    } catch (err) {
      console.error('Failed to load archive data:', err);
    } finally {
      setLoading(false);
    }
  };

  const filteredAnswers = answers.filter((entry) => {
    if (
      selectedConversationId !== 'all' &&
      entry.assistantMessage.conversationId !== selectedConversationId
    ) {
      return false;
    }

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const inUser = entry.userMessage?.content.toLowerCase().includes(q);
      const inAnswer = entry.assistantMessage.content.toLowerCase().includes(q);
      const inCitations = entry.assistantMessage.citations?.some(
        (c) =>
          c.documentName.toLowerCase().includes(q) ||
          c.quote.toLowerCase().includes(q)
      );
      return inUser || inAnswer || inCitations;
    }

    return true;
  });

  const selectedEntry = answers.find(
    (e) => e.assistantMessage.id === selectedAnswerId
  );

  const handleCopySelected = () => {
    if (!selectedEntry) return;
    navigator.clipboard.writeText(selectedEntry.assistantMessage.content);
    setCopyStatus(true);
    setTimeout(() => setCopyStatus(false), 2000);
  };

  const handleExportSelectedMD = () => {
    if (!selectedEntry) return;
    const msg = selectedEntry.assistantMessage;
    const userQ = selectedEntry.userMessage?.content || 'Question';

    let md = `# Question: ${userQ}\n\n`;
    md += `*Generated: ${new Date(msg.createdAt).toLocaleString()}*\n\n`;
    md += `## Answer\n\n${msg.content}\n\n`;

    if (msg.citations && msg.citations.length > 0) {
      md += `## Citations\n\n`;
      msg.citations.forEach((c) => {
        md += `### [${c.marker}] ${c.documentName} (Page ${c.pageNumber})\n`;
        md += `> "${c.quote}"\n\n`;
      });
    }

    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `answer-${msg.id.slice(0, 10)}.md`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Previous answers"
      description="Review past answers, inspect cited quotes, or reopen them in the workspace."
      maxWidth="2xl"
      noPadding
    >
      <div className="flex flex-col h-[75vh] min-h-[420px] text-[var(--text)]">
        {/* Filter and Search Bar */}
        <div className="p-3.5 bg-[var(--surface)] border-b border-[var(--border)] flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 shrink-0">
          <div className="flex-1 min-w-0">
            <Input
              label="Search previous answers"
              hideLabel
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search previous answers by keywords, quotes, or document..."
              leftIcon={<Search size={14} />}
            />
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="flex items-center gap-1.5 text-xs text-[var(--text-muted)] shrink-0">
              <Filter size={13} aria-hidden="true" />
              <span>Thread:</span>
            </div>
            <div className="w-48 sm:w-56">
              <Select
                label="Filter by thread"
                hideLabel
                value={selectedConversationId}
                onChange={(e) => setSelectedConversationId(e.target.value)}
              >
                <option value="all">All threads ({conversations.length})</option>
                {conversations.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title}
                  </option>
                ))}
              </Select>
            </div>
          </div>
        </div>

        {/* Two-panel master-detail */}
        <div className="flex-1 flex flex-col md:flex-row overflow-hidden min-h-0">
          {/* Answers List Left Column */}
          <div className="w-full md:w-80 border-b md:border-b-0 md:border-r border-[var(--border)] flex flex-col h-48 sm:h-56 md:h-full bg-[var(--surface-subtle)] shrink-0 overflow-hidden">
            <div className="px-3.5 py-2.5 border-b border-[var(--border)] bg-[var(--surface)] text-xs font-semibold text-[var(--text-muted)] flex items-center justify-between shrink-0">
              <span>Answers ({filteredAnswers.length})</span>
              <span className="font-mono text-[11px] text-[var(--accent)]">newest first</span>
            </div>

            <div className="flex-1 overflow-y-auto p-2.5 space-y-2">
              {loading ? (
                <div className="p-8 text-center text-xs text-[var(--text-muted)]">
                  Loading previous answers...
                </div>
              ) : filteredAnswers.length === 0 ? (
                <div className="p-8 text-center text-xs text-[var(--text-muted)]">
                  No previous answers found matching your search.
                </div>
              ) : (
                filteredAnswers.map((entry) => {
                  const isSelected =
                    entry.assistantMessage.id ===
                    (selectedEntry?.assistantMessage.id || selectedAnswerId);
                  const isCurrentConv =
                    entry.assistantMessage.conversationId === currentConversationId;

                  return (
                    <button
                      key={entry.assistantMessage.id}
                      type="button"
                      onClick={() => setSelectedAnswerId(entry.assistantMessage.id)}
                      className={`w-full p-3 rounded-[8px] border transition-colors cursor-pointer text-left ${
                        isSelected
                          ? 'bg-[var(--surface)] border-[var(--accent)]'
                          : 'bg-[var(--surface)] hover:border-[var(--border-strong)] border-[var(--border)]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1 mb-1.5">
                        <span className="text-[11px] text-[var(--text-muted)] flex items-center gap-1.5 truncate">
                          <MessageSquare size={12} className="shrink-0 text-[var(--accent)]" aria-hidden="true" />
                          <span className="truncate max-w-[140px] font-medium">
                            {entry.conversation?.title || 'Study thread'}
                          </span>
                        </span>
                        <span className="font-mono text-[11px] text-[var(--text-muted)] shrink-0 tabular-nums">
                          {new Date(entry.assistantMessage.createdAt).toLocaleDateString([], {
                            month: 'short',
                            day: 'numeric',
                          })}
                        </span>
                      </div>

                      <p className="text-xs font-medium text-[var(--text)] line-clamp-2 mb-2">
                        &ldquo;{entry.userMessage?.content || 'Question'}&rdquo;
                      </p>

                      <div className="flex items-center gap-1.5 text-[11px]">
                        {entry.assistantMessage.citations &&
                        entry.assistantMessage.citations.length > 0 ? (
                          <span className="inline-flex items-center gap-1 text-[var(--accent)] bg-[var(--accent-soft)] px-2 py-0.5 rounded-[4px] font-mono font-medium">
                            {entry.assistantMessage.citations.length} citations
                          </span>
                        ) : (
                          <span className="text-[var(--text-muted)] bg-[var(--surface-subtle)] px-2 py-0.5 rounded-[4px] font-mono">
                            No citations
                          </span>
                        )}

                        {isCurrentConv && (
                          <span className="text-[var(--success)] bg-[var(--success-soft)] px-2 py-0.5 rounded-[4px] font-sans font-medium">
                            Active thread
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Answer Preview Right Column */}
          <div className="flex-1 flex flex-col h-full bg-[var(--surface)] overflow-hidden min-w-0">
            {selectedEntry ? (
              <>
                <div className="p-4 sm:p-5 border-b border-[var(--border)] bg-[var(--surface-subtle)] shrink-0 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs text-[var(--text-muted)] min-w-0">
                      <span className="font-medium text-[var(--accent)] truncate">
                        {selectedEntry.conversation?.title || 'Study thread'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="shrink-0 font-mono text-[11px] tabular-nums">
                        {new Date(selectedEntry.assistantMessage.createdAt).toLocaleString()}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={handleCopySelected}
                        leftIcon={
                          copyStatus ? (
                            <Check size={13} className="text-[var(--success)]" />
                          ) : (
                            <Copy size={13} />
                          )
                        }
                      >
                        {copyStatus ? 'Copied' : 'Copy'}
                      </Button>

                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={handleExportSelectedMD}
                        leftIcon={<Download size={13} />}
                      >
                        Export Markdown
                      </Button>

                      <Button
                        variant="primary"
                        size="sm"
                        onClick={() => {
                          const firstCit = selectedEntry.assistantMessage.citations?.[0];
                          onSelectAnswer(
                            selectedEntry.assistantMessage.conversationId,
                            selectedEntry.assistantMessage.id,
                            firstCit
                          );
                          onClose();
                        }}
                        leftIcon={<ExternalLink size={13} />}
                      >
                        Open beside document
                      </Button>
                    </div>
                  </div>

                  <div className="bg-[var(--surface)] border border-[var(--border)] rounded-[8px] p-3.5 text-xs">
                    <span className="font-semibold text-[var(--text-muted)] block mb-1">
                      Question
                    </span>
                    <p className="font-display text-base text-[var(--text)] leading-relaxed">
                      &ldquo;{selectedEntry.userMessage?.content || 'No question recorded.'}&rdquo;
                    </p>
                  </div>
                </div>

                <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5 min-w-0">
                  {selectedEntry.assistantMessage.status === 'no_relevant_passages' ||
                  selectedEntry.assistantMessage.status === 'insufficient_evidence' ? (
                    <div className="p-4 border border-[color-mix(in_srgb,var(--warning)_40%,transparent)] bg-[var(--warning-soft)] rounded-[8px] text-[var(--warning)] space-y-1.5">
                      <div className="flex items-center gap-2 text-xs font-semibold">
                        <AlertTriangle size={15} aria-hidden="true" />
                        <span>Not enough evidence</span>
                      </div>
                      <p className="text-sm text-[var(--text)] break-words">
                        {selectedEntry.assistantMessage.content}
                      </p>
                    </div>
                  ) : (
                    <div className="min-w-0">
                      <span className="text-xs font-semibold text-[var(--text-muted)] block mb-2">
                        Answer
                      </span>
                      <div className="ai-answer">
                        <SafeMarkdown
                          content={selectedEntry.assistantMessage.content}
                          onCitationClick={(marker) => {
                            const cit = selectedEntry.assistantMessage.citations?.find(
                              (c) => c.marker === marker
                            );
                            if (cit) {
                              onSelectAnswer(
                                selectedEntry.assistantMessage.conversationId,
                                selectedEntry.assistantMessage.id,
                                cit
                              );
                              onClose();
                            }
                          }}
                        />
                      </div>
                    </div>
                  )}

                  {selectedEntry.assistantMessage.citations &&
                    selectedEntry.assistantMessage.citations.length > 0 && (
                      <div className="mt-6 pt-5 border-t border-[var(--border)]">
                        <span className="text-xs font-semibold text-[var(--text-muted)] block mb-3">
                          Sources ({selectedEntry.assistantMessage.citations.length})
                        </span>

                        <div className="space-y-2.5">
                          {selectedEntry.assistantMessage.citations.map((c, idx) => (
                            <button
                              key={`cit-${c.marker}-${idx}`}
                              type="button"
                              onClick={() => {
                                onSelectAnswer(
                                  selectedEntry.assistantMessage.conversationId,
                                  selectedEntry.assistantMessage.id,
                                  c
                                );
                                onClose();
                              }}
                              className="w-full text-left p-3.5 bg-[var(--surface-subtle)] hover:border-[var(--border-strong)] border border-[var(--border)] rounded-[8px] text-xs cursor-pointer transition-colors"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-1.5 mb-2 min-w-0">
                                <div className="flex items-center gap-2 min-w-0 flex-1">
                                  <span className="cit-chip !m-0 shrink-0">{c.marker}</span>
                                  <span className="font-semibold text-[var(--text)] truncate">
                                    {c.documentName}
                                  </span>
                                  <span className="font-mono text-[11px] text-[var(--text-muted)] shrink-0 tabular-nums">
                                    · Page {c.pageNumber}
                                  </span>
                                </div>
                                <span className="text-xs text-[var(--accent)] inline-flex items-center gap-1 shrink-0 font-semibold">
                                  <span>View in document</span>
                                  <ChevronRight size={14} aria-hidden="true" />
                                </span>
                              </div>
                              <p className="text-[var(--text)] border border-[var(--border)] bg-[var(--surface)] rounded-[6px] px-3 py-2 break-words leading-relaxed">
                                &ldquo;{c.quote}&rdquo;
                              </p>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                </div>
              </>
            ) : (
              <div className="flex-1 flex items-center justify-center p-8 text-center text-sm text-[var(--text-muted)]">
                Select an answer from the list to view details.
              </div>
            )}
          </div>
        </div>
      </div>
    </Modal>
  );
};
