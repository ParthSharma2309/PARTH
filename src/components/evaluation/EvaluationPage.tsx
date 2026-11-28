import React, { useState, useEffect } from 'react';
import {
  RotateCcw,
  Plus,
  Trash2,
  Clock,
  AlertTriangle,
  Loader2,
  Download,
  Check,
  X,
  ChevronDown,
} from 'lucide-react';
import {
  EvaluationItem,
  EvaluationRun,
  EvaluationItemResult,
  DocumentRecord,
} from '../../types/index.ts';
import {
  getEvaluationItems,
  saveEvaluationItem,
  deleteEvaluationItem,
  getEvaluationRuns,
  getSettings,
} from '../../services/storage.ts';
import {
  runEvaluationSuite,
  checkEvaluationThreshold,
  exportEvaluationRunAsJson,
  computeEvaluationMetrics,
  formatPercentage,
} from '../../services/evalRunner.ts';
import { useToast } from '../ui/Toast.tsx';
import { Button, IconButton } from '../ui/Button.tsx';
import { Input, Select } from '../ui/Input.tsx';
import { Modal } from '../ui/Modal.tsx';
import { StatusBadge } from '../ui/Badge.tsx';

interface EvaluationPageProps {
  documents: DocumentRecord[];
}

function cleanDocumentNameDisplay(name: string): string {
  return name.replace(/\.pdf$/i, '').replace(/_/g, ' ').replace(/\s+/g, ' ').trim() || name;
}

function cleanQuestionText(question: string, expectedDocumentName?: string): string {
  let result = question;
  if (expectedDocumentName) {
    const cleaned = cleanDocumentNameDisplay(expectedDocumentName);
    if (cleaned !== expectedDocumentName) {
      result = result.split(expectedDocumentName).join(cleaned);
    }
  }
  return result.replace(/([A-Za-z0-9][A-Za-z0-9_.\-]*)\.pdf\b/gi, (_m, stem: string) =>
    stem.replace(/_/g, ' ').replace(/\s+/g, ' ').trim()
  );
}

function isDocumentMissingFromLibrary(
  documents: DocumentRecord[],
  expectedDocumentId?: string,
  expectedDocumentName?: string
): boolean {
  if (expectedDocumentId) {
    return !documents.some((d) => d.id === expectedDocumentId);
  }
  if (
    expectedDocumentName &&
    !/^(any|any indexed document|indexed document)$/i.test(expectedDocumentName.trim())
  ) {
    return !documents.some((d) => d.name === expectedDocumentName);
  }
  return false;
}

export const EvaluationPage: React.FC<EvaluationPageProps> = ({ documents }) => {
  const [items, setItems] = useState<EvaluationItem[]>([]);
  const [runs, setRuns] = useState<EvaluationRun[]>([]);
  const [isRunning, setIsRunning] = useState<boolean>(false);
  const [currentProgress, setCurrentProgress] = useState<{
    completed: number;
    total: number;
    currentQuestion: string;
  } | null>(null);

  const [showAddModal, setShowAddModal] = useState<boolean>(false);
  const [newItemQuestion, setNewItemQuestion] = useState<string>('');
  const [newItemDocId, setNewItemDocId] = useState<string>('');
  const [newItemPages, setNewItemPages] = useState<string>('');
  const [newItemAnswerable, setNewItemAnswerable] = useState<boolean>(true);

  const { showToast } = useToast();
  const readyDocs = documents.filter((d) => String(d.status).toLowerCase() === 'ready');
  const isDeveloperMode =
    typeof window !== 'undefined' &&
    (window.localStorage.getItem('documind_developer_mode') === 'true' ||
      new URLSearchParams(window.location.search).get('dev') === '1');

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    try {
      const [allItems, allRuns] = await Promise.all([
        getEvaluationItems(),
        getEvaluationRuns(),
      ]);
      setItems(allItems);
      setRuns(allRuns);
    } catch (err) {
      console.error('Failed to load evaluation items or runs:', err);
    }
  };

  const handleRunEvaluation = async () => {
    if (items.length === 0) {
      if (readyDocs.length === 0) {
        showToast({
          message: 'Please upload at least one ready PDF document first in Documents.',
          type: 'error',
        });
        return;
      }
      await handleSeedSampleTests();
      return;
    }

    setIsRunning(true);
    setCurrentProgress({
      completed: 0,
      total: items.length,
      currentQuestion: items[0].question,
    });

    try {
      const settings = await getSettings();
      const newRun = await runEvaluationSuite(
        items,
        settings,
        (completed, total, latestResult) => {
          setCurrentProgress({
            completed,
            total,
            currentQuestion: latestResult?.question || '',
          });
        }
      );

      setRuns((prev) => [newRun, ...prev]);

      const thresholdCheck = checkEvaluationThreshold(newRun, 90);
      if (thresholdCheck.passed) {
        showToast({
          message: `Quality check passed: ${thresholdCheck.citationAccuracy}% citation accuracy`,
          type: 'success',
        });
      } else {
        showToast({
          message: `Citation accuracy ${thresholdCheck.citationAccuracy}% is below the 90% target`,
          type: 'error',
        });
      }
    } catch (err: any) {
      console.error('Evaluation run error:', err);
      showToast({ message: `Quality check failed: ${err.message}`, type: 'error' });
    } finally {
      setIsRunning(false);
      setCurrentProgress(null);
    }
  };

  const handleExportRunJson = (runToExport: EvaluationRun) => {
    try {
      const { blob, fileName } = exportEvaluationRunAsJson(runToExport);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      showToast({
        message: `Report exported as JSON (${(blob.size / 1024).toFixed(1)} KB)`,
        type: 'success',
      });
    } catch (err: any) {
      showToast({ message: `Export failed: ${err.message}`, type: 'error' });
    }
  };

  const handleSeedSampleTests = async () => {
    if (readyDocs.length === 0) return;
    const doc1 = readyDocs[0];
    const doc2 = readyDocs.length > 1 ? readyDocs[1] : doc1;

    const samples: EvaluationItem[] = [
      {
        id: `eval_sample_${Date.now()}_1`,
        question: `What are the core findings or conclusions in ${doc1.name}?`,
        expectedDocumentId: doc1.id,
        expectedDocumentName: doc1.name,
        expectedPages: [1],
        isAnswerable: true,
      },
      {
        id: `eval_sample_${Date.now()}_2`,
        question: `What methods, measurements, or examples appear in ${doc1.name}?`,
        expectedDocumentId: doc1.id,
        expectedDocumentName: doc1.name,
        expectedPages: [1, 2],
        isAnswerable: true,
      },
      {
        id: `eval_sample_${Date.now()}_3`,
        question: `Summarize the main procedure or argument in ${doc2.name}.`,
        expectedDocumentId: doc2.id,
        expectedDocumentName: doc2.name,
        expectedPages: [1],
        isAnswerable: true,
      },
      {
        id: `eval_sample_${Date.now()}_4`,
        question: `What historical patents from 1820 are cited in ${doc1.name}?`,
        expectedDocumentId: doc1.id,
        expectedDocumentName: doc1.name,
        expectedPages: [],
        isAnswerable: false,
      },
    ];

    for (const item of samples) {
      await saveEvaluationItem(item);
    }
    setItems(samples);
    showToast({ message: 'Loaded 4 sample check questions', type: 'info' });
  };

  const handleAddItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newItemQuestion.trim()) return;

    const parsedPages = newItemPages
      .split(',')
      .map((p) => parseInt(p.trim(), 10))
      .filter((n) => !isNaN(n) && n > 0);

    const doc = readyDocs.find((d) => d.id === newItemDocId);

    const item: EvaluationItem = {
      id: `eval_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      question: newItemQuestion.trim(),
      expectedDocumentId: newItemDocId || undefined,
      expectedDocumentName: doc?.name || undefined,
      expectedPages: parsedPages,
      isAnswerable: newItemAnswerable,
    };

    await saveEvaluationItem(item);
    setItems((prev) => [...prev, item]);
    setShowAddModal(false);
    setNewItemQuestion('');
    setNewItemDocId('');
    setNewItemPages('');
    setNewItemAnswerable(true);
    showToast({ message: 'Test question added', type: 'success' });
  };

  const handleDeleteItem = async (itemId: string) => {
    await deleteEvaluationItem(itemId);
    setItems((prev) => prev.filter((i) => i.id !== itemId));
  };

  const latestRun = runs.length > 0 ? runs[0] : null;
  const hasValidRun = Boolean(latestRun && latestRun.itemCount > 0 && latestRun.itemResults.length > 0);

  const isResultDocRemoved = (q: EvaluationItemResult): boolean => {
    const linkedItem = items.find((it) => it.id === q.itemId);
    return isDocumentMissingFromLibrary(
      documents,
      linkedItem?.expectedDocumentId,
      q.expectedDocumentName || linkedItem?.expectedDocumentName
    );
  };

  const activeRunResults =
    hasValidRun && latestRun
      ? latestRun.itemResults.filter((q) => !isResultDocRemoved(q))
      : [];
  const removedRunResults =
    hasValidRun && latestRun
      ? latestRun.itemResults.filter((q) => isResultDocRemoved(q))
      : [];
  const hasActiveMetrics = Boolean(hasValidRun && activeRunResults.length > 0);

  const runMetrics =
    hasActiveMetrics && latestRun
      ? removedRunResults.length === 0 && latestRun.metrics.counts
        ? latestRun.metrics
        : computeEvaluationMetrics(activeRunResults)
      : null;

  const rawScore1 = runMetrics ? Math.round(runMetrics.citationValidity) : 0;
  const rawScore2 = runMetrics ? Math.round(runMetrics.recallAt5) : 0;
  const rawScore3 = runMetrics
    ? Math.round(runMetrics.faithfulnessAndAbstention ?? runMetrics.abstentionPrecision ?? 0)
    : 0;

  const counts = runMetrics?.counts || {
    citationNumerator: 0,
    citationDenominator: 0,
    citationCasesCount: 0,
    recallNumerator: 0,
    recallDenominator: 0,
    faithfulnessNumerator: 0,
    faithfulnessDenominator: 0,
    trueAnswers: 0,
    trueAbstains: 0,
    falseAbstains: 0,
    falseAnswers: 0,
    ungroundedAnswers: 0,
  };

  const DEPLOYMENT_THRESHOLD = 90;
  const hasInsufficientModelQuotes = hasActiveMetrics && counts.citationDenominator === 0;

  const scoreCards = [
    {
      title: 'Citation accuracy',
      score: rawScore1,
      hasScore: hasActiveMetrics && !hasInsufficientModelQuotes,
      isBelowTarget: hasActiveMetrics && !hasInsufficientModelQuotes && rawScore1 < DEPLOYMENT_THRESHOLD,
      summaryLine: !hasActiveMetrics
        ? 'No citations checked yet'
        : hasInsufficientModelQuotes
        ? 'Not enough quotes to score'
        : `${counts.citationNumerator} of ${counts.citationDenominator} quotes matched`,
      description: 'How often a cited quote appears on the cited page.',
    },
    {
      title: 'Top-5 passage recall',
      score: rawScore2,
      hasScore: hasActiveMetrics,
      isBelowTarget: hasActiveMetrics && rawScore2 < DEPLOYMENT_THRESHOLD,
      summaryLine: hasActiveMetrics
        ? `${counts.recallNumerator} of ${counts.recallDenominator} target passages found`
        : 'No target passages checked yet',
      description: 'How often the right passage is found in the top 5 search results.',
    },
    {
      title: 'Answer faithfulness',
      score: rawScore3,
      hasScore: hasActiveMetrics,
      isBelowTarget: hasActiveMetrics && rawScore3 < DEPLOYMENT_THRESHOLD,
      summaryLine: hasActiveMetrics
        ? `${counts.faithfulnessNumerator} of ${counts.faithfulnessDenominator} answers accurate`
        : 'No answers checked yet',
      description: 'How often answers stay grounded in your files and abstain when unsupported.',
    },
  ];

  const thresholdCheck =
    hasActiveMetrics && latestRun
      ? removedRunResults.length === 0
        ? checkEvaluationThreshold(latestRun, 90)
        : {
            passed: rawScore1 >= 90,
            citationAccuracy: rawScore1,
            threshold: 90,
          }
      : null;

  const activeQueuedItems = items.filter(
    (item) =>
      !isDocumentMissingFromLibrary(
        documents,
        item.expectedDocumentId,
        item.expectedDocumentName
      )
  );
  const removedQueuedItems = items.filter((item) =>
    isDocumentMissingFromLibrary(
      documents,
      item.expectedDocumentId,
      item.expectedDocumentName
    )
  );

  const attentionEntries: Array<{
    key: string;
    question: string;
    expectedDocumentName?: string;
    linkedItemId?: string;
  }> = hasValidRun
    ? [
        ...removedRunResults.map((q, idx) => {
          const linkedItem = items.find((it) => it.id === q.itemId);
          return {
            key: q.itemId || `removed_res_${idx}`,
            question: q.question,
            expectedDocumentName: q.expectedDocumentName || linkedItem?.expectedDocumentName,
            linkedItemId: linkedItem?.id,
          };
        }),
        ...removedQueuedItems
          .filter((item) => !removedRunResults.some((q) => q.itemId === item.id))
          .map((item) => ({
            key: item.id,
            question: item.question,
            expectedDocumentName: item.expectedDocumentName,
            linkedItemId: item.id,
          })),
      ]
    : removedQueuedItems.map((item) => ({
        key: item.id,
        question: item.question,
        expectedDocumentName: item.expectedDocumentName,
        linkedItemId: item.id,
      }));

  return (
    <div className="w-full text-[var(--text)]">
      {/* Header */}
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8 pb-5 border-b border-[var(--border)]">
        <div>
          <h1 className="font-display font-semibold text-[var(--text)] leading-[1.2] tracking-[-0.01em]">
            Quality report
          </h1>
          <p className="text-sm text-[var(--text-muted)] mt-1">
            How well answers and citations match your documents.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setShowAddModal(true)}
            leftIcon={<Plus size={14} className="text-[var(--accent)]" />}
          >
            Add Test Case
          </Button>

          {hasValidRun && latestRun && (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => handleExportRunJson(latestRun)}
              leftIcon={<Download size={14} className="text-[var(--accent)]" />}
            >
              Export JSON
            </Button>
          )}

          <Button
            variant="primary"
            size="sm"
            onClick={handleRunEvaluation}
            disabled={isRunning}
            isLoading={isRunning}
            leftIcon={!isRunning ? <RotateCcw size={14} /> : undefined}
          >
            {isRunning
              ? `Running (${currentProgress ? `${currentProgress.completed}/${currentProgress.total}` : '...'})`
              : hasValidRun
              ? 'Run again'
              : 'Run Quality Check'}
          </Button>
        </div>
      </header>

      {/* Developer Gate Banner */}
      {isDeveloperMode && !isRunning && (
        <div className="mb-8">
          {!hasActiveMetrics ? (
            <div className="p-4 sm:p-5 rounded-[8px] border border-[var(--border-strong)] bg-[var(--surface)] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start sm:items-center gap-3">
                <Clock size={16} className="text-[var(--text-muted)] shrink-0 mt-0.5 sm:mt-0" aria-hidden="true" />
                <div>
                  <p className="text-sm font-semibold text-[var(--text)]">
                    Quality Gate: Awaiting Run
                  </p>
                  <p className="text-xs text-[var(--text-muted)] mt-0.5">
                    Run the quality check to measure citation accuracy against the 90% target.
                  </p>
                </div>
              </div>
            </div>
          ) : thresholdCheck?.passed ? (
            <div className="p-4 sm:p-5 rounded-[8px] border border-[color-mix(in_srgb,var(--success)_35%,transparent)] bg-[var(--success-soft)] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <p className="text-sm font-semibold text-[var(--text)]">
                  Quality Gate: Passed ({formatPercentage(thresholdCheck.citationAccuracy)} &ge; {thresholdCheck.threshold}%)
                </p>
                <p className="text-xs text-[var(--text-muted)] mt-0.5">
                  Citation accuracy met target across {latestRun?.itemCount} test questions.
                </p>
              </div>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => latestRun && handleExportRunJson(latestRun)}
                leftIcon={<Download size={14} />}
              >
                Download JSON
              </Button>
            </div>
          ) : (
            <div className="p-4 sm:p-5 rounded-[8px] border border-[color-mix(in_srgb,var(--danger)_35%,transparent)] bg-[var(--danger-soft)] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start sm:items-center gap-3">
                <AlertTriangle size={16} className="text-[var(--danger)] shrink-0 mt-0.5 sm:mt-0" aria-hidden="true" />
                <div>
                  <p className="text-sm font-semibold text-[var(--text)]">
                    {hasInsufficientModelQuotes
                      ? 'Quality Gate: Not enough quotes to score'
                      : `Quality Gate: Below Target (${formatPercentage(thresholdCheck?.citationAccuracy)} < ${thresholdCheck?.threshold}%)`}
                  </p>
                  <p className="text-xs text-[var(--text-muted)] mt-0.5">
                    Review the unverified answers below or adjust retrieval settings.
                  </p>
                </div>
              </div>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => latestRun && handleExportRunJson(latestRun)}
                leftIcon={<Download size={14} />}
              >
                Download JSON
              </Button>
            </div>
          )}
        </div>
      )}

      {/* Live Progress Banner */}
      {isRunning && currentProgress && (
        <div className="p-4 mb-8 border border-[var(--accent)] rounded-[8px] bg-[var(--surface)]">
          <div className="flex items-center justify-between text-xs font-semibold mb-2">
            <span className="flex items-center gap-2 text-[var(--accent)]">
              <Loader2 size={14} className="animate-spin" aria-hidden="true" />
              <span>
                Checking question {currentProgress.completed + 1} of {currentProgress.total}...
              </span>
            </span>
            <span className="font-mono tabular-nums">
              {Math.round((currentProgress.completed / currentProgress.total) * 100)}%
            </span>
          </div>
          <div className="w-full bg-[var(--surface-subtle)] h-2 rounded-[4px] overflow-hidden border border-[var(--border)]">
            <div
              className="bg-[var(--accent)] h-full transition-all duration-300"
              style={{ width: `${(currentProgress.completed / currentProgress.total) * 100}%` }}
            />
          </div>
          <p className="font-mono text-xs text-[var(--text-muted)] mt-2 truncate">
            Question: &ldquo;{currentProgress.currentQuestion}&rdquo;
          </p>
        </div>
      )}

      {/* 3 Metric Summary Panels (flat, tabular) */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-10">
        {scoreCards.map((card, idx) => (
          <section
            key={idx}
            className="flex flex-col justify-between p-5 sm:p-6 rounded-[8px] bg-[var(--surface)] border border-[var(--border)] gap-4"
          >
            <div className="space-y-1">
              <h2 className="text-base font-semibold text-[var(--text)]">{card.title}</h2>
              <p className="text-xs text-[var(--text-muted)] leading-relaxed">{card.description}</p>
            </div>

            <div className="space-y-2">
              <div className="flex items-baseline justify-between gap-2">
                <span
                  className={`font-mono text-3xl font-semibold tabular-nums ${
                    card.isBelowTarget ? 'text-[var(--danger)]' : 'text-[var(--text)]'
                  }`}
                >
                  {card.hasScore ? `${card.score}%` : '--'}
                </span>
                {card.isBelowTarget && (
                  <span className="text-xs font-medium text-[var(--danger)]">
                    Below 90% target
                  </span>
                )}
              </div>

              <div className="w-full h-2 rounded-[4px] bg-[var(--surface-subtle)] overflow-hidden border border-[var(--border)]">
                <div
                  className={`h-full transition-all duration-300 ${
                    card.isBelowTarget ? 'bg-[var(--danger)]' : 'bg-[var(--accent)]'
                  }`}
                  style={{ width: `${card.hasScore ? Math.min(100, Math.max(0, card.score)) : 0}%` }}
                />
              </div>

              <p className="text-xs font-medium text-[var(--text)] tabular-nums">
                {card.summaryLine}
              </p>
            </div>
          </section>
        ))}
      </div>

      {/* Test Questions & Results List */}
      <div className="space-y-3 mb-10">
        {hasValidRun && latestRun ? (
          <details className="group mb-3">
            <summary className="list-none [&::-webkit-details-marker]:hidden cursor-pointer select-none flex flex-wrap items-center justify-between gap-2 py-1">
              <h2 className="text-base font-semibold text-[var(--text)]">Test questions</h2>
              <div className="flex items-center gap-3 text-xs text-[var(--text-muted)]">
                <span className="tabular-nums">{activeRunResults.length} checked</span>
                <span className="inline-flex items-center gap-1 font-semibold text-[var(--accent)] hover:underline">
                  <span>Details</span>
                  <ChevronDown
                    size={13}
                    className="transition-transform group-open:rotate-180"
                    aria-hidden="true"
                  />
                </span>
              </div>
            </summary>

            <div className="mt-2.5 p-3.5 rounded-[8px] bg-[var(--surface-subtle)] border border-[var(--border)] text-xs text-[var(--text-muted)] space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[var(--border)]">
                <span>Run ID</span>
                <span className="font-mono text-[11px] text-[var(--text)] break-all">
                  {latestRun.id}
                </span>
              </div>
              {activeRunResults.length === 0 ? (
                <p>No active test cases in this run.</p>
              ) : (
                <div className="space-y-1.5">
                  {activeRunResults.map((q, idx) => (
                    <div
                      key={q.itemId || idx}
                      className="flex flex-wrap items-center justify-between gap-2"
                    >
                      <span
                        className="truncate max-w-[360px] text-[var(--text)]"
                        title={q.expectedDocumentName || 'Your documents'}
                      >
                        {cleanDocumentNameDisplay(q.expectedDocumentName || 'Your documents')}
                      </span>
                      <span className="font-mono text-[11px] tabular-nums">
                        {q.retrievalLatencyMs}ms lookup · {q.totalLatencyMs}ms total
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </details>
        ) : (
          <div className="mb-3 space-y-1">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-[var(--text)]">Test questions</h2>
              <span className="text-xs text-[var(--text-muted)] tabular-nums">
                {activeQueuedItems.length} queued
              </span>
            </div>
            <p className="text-xs text-[var(--text-muted)]">
              Queued questions for your documents
            </p>
          </div>
        )}

        {!hasValidRun ? (
          items.length === 0 ? (
            <div className="text-center py-12 p-6 bg-[var(--surface)] border border-[var(--border)] rounded-[8px]">
              <p className="text-sm text-[var(--text-muted)] mb-4">
                No test questions added yet.
              </p>
              <Button variant="primary" size="sm" onClick={handleSeedSampleTests}>
                Load Sample Questions
              </Button>
            </div>
          ) : (
            <div className="divide-y divide-[var(--border)] border border-[var(--border)] rounded-[8px] bg-[var(--surface)]">
              {activeQueuedItems.map((item) => (
                <div
                  key={item.id}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3"
                >
                  <p className="text-sm font-medium text-[var(--text)] min-w-0 flex-1">
                    {cleanQuestionText(item.question, item.expectedDocumentName)}
                  </p>
                  <div className="flex items-center gap-2 shrink-0 flex-wrap">
                    <StatusBadge status="Queued" size="sm" />
                    <IconButton
                      variant="danger"
                      size="sm"
                      aria-label="Remove test question"
                      onClick={() => handleDeleteItem(item.id)}
                    >
                      <Trash2 size={14} />
                    </IconButton>
                  </div>
                </div>
              ))}
            </div>
          )
        ) : (
          <div className="divide-y divide-[var(--border)] border border-[var(--border)] rounded-[8px] bg-[var(--surface)]">
            {activeRunResults.map((q, idx) => {
              const isCheck = q.isAnswerable
                ? q.actualAnswerable && (q.validMarkersCount > 0 || q.citationValidityRate > 0)
                : !q.actualAnswerable;
              const badgeText = isCheck ? 'Grounded' : 'Not grounded';
              const badgeClass = isCheck
                ? 'bg-[var(--success-soft)] text-[var(--success)] border-[color-mix(in_srgb,var(--success)_35%,transparent)]'
                : 'bg-[var(--danger-soft)] text-[var(--danger)] border-[color-mix(in_srgb,var(--danger)_35%,transparent)]';

              return (
                <div
                  key={q.itemId || idx}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3.5"
                >
                  <p className="text-sm font-medium text-[var(--text)] min-w-0 flex-1">
                    {cleanQuestionText(q.question, q.expectedDocumentName)}
                  </p>

                  <span
                    className={`inline-flex items-center gap-1.5 px-3 py-1 font-sans text-xs font-semibold rounded-[999px] border shrink-0 self-start sm:self-auto ${badgeClass}`}
                  >
                    {isCheck ? (
                      <Check size={12} className="shrink-0" aria-hidden="true" />
                    ) : (
                      <X size={12} className="shrink-0" aria-hidden="true" />
                    )}
                    <span>{badgeText}</span>
                  </span>
                </div>
              );
            })}
          </div>
        )}

        {attentionEntries.length > 0 && (
          <details className="group pt-2">
            <summary className="list-none [&::-webkit-details-marker]:hidden cursor-pointer select-none flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-[8px] bg-[var(--surface-subtle)] border border-[var(--border)] text-xs text-[var(--text-muted)] hover:border-[var(--border-strong)] transition-colors">
              <div className="flex items-center gap-2">
                <AlertTriangle size={14} className="shrink-0" aria-hidden="true" />
                <span className="font-semibold text-[var(--text)]">Needs attention</span>
                <span className="font-mono tabular-nums">({attentionEntries.length})</span>
              </div>
              <span className="inline-flex items-center gap-1 font-medium">
                <span>Document removed</span>
                <ChevronDown
                  size={13}
                  className="transition-transform group-open:rotate-180"
                  aria-hidden="true"
                />
              </span>
            </summary>

            <div className="mt-2 divide-y divide-[var(--border)] border border-[var(--border)] rounded-[8px] bg-[var(--surface)]">
              {attentionEntries.map((entry) => (
                <div
                  key={entry.key}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3"
                >
                  <p className="text-xs sm:text-sm font-medium text-[var(--text)] min-w-0 flex-1">
                    {cleanQuestionText(entry.question, entry.expectedDocumentName)}
                  </p>
                  <div className="flex items-center gap-2 shrink-0 self-start sm:self-auto flex-wrap">
                    <StatusBadge status="Source Deleted" size="sm" />
                    {entry.linkedItemId && (
                      <Button
                        variant="danger"
                        size="sm"
                        onClick={() => handleDeleteItem(entry.linkedItemId!)}
                        leftIcon={<Trash2 size={13} />}
                      >
                        Remove
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </details>
        )}
      </div>

      {/* Add Test Case Modal */}
      <Modal
        isOpen={showAddModal}
        onClose={() => setShowAddModal(false)}
        title="Add Test Question"
        description="Check whether answers stay grounded and cite the expected document pages."
        maxWidth="md"
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setShowAddModal(false)}>
              Cancel
            </Button>
            <Button variant="primary" size="sm" type="submit" form="add-eval-item-form">
              Save Test Question
            </Button>
          </>
        }
      >
        <form id="add-eval-item-form" onSubmit={handleAddItem} className="space-y-4">
          <Input
            label="Question to test"
            type="text"
            value={newItemQuestion}
            onChange={(e) => setNewItemQuestion(e.target.value)}
            placeholder="e.g. What sample size was reported in Study 2?"
            required
          />

          <Select
            label="Target Document (optional)"
            value={newItemDocId}
            onChange={(e) => setNewItemDocId(e.target.value)}
          >
            <option value="">Any ready document</option>
            {readyDocs.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name} ({d.pageCount} pages)
              </option>
            ))}
          </Select>

          <Input
            label="Expected Pages (e.g. 1, 2)"
            type="text"
            value={newItemPages}
            onChange={(e) => setNewItemPages(e.target.value)}
            placeholder="1, 2"
          />

          <div className="flex items-center gap-2.5 pt-1">
            <input
              type="checkbox"
              id="answerable"
              checked={newItemAnswerable}
              onChange={(e) => setNewItemAnswerable(e.target.checked)}
              className="w-4 h-4 rounded-[4px] accent-[var(--accent)]"
            />
            <label htmlFor="answerable" className="text-xs font-medium text-[var(--text)] cursor-pointer">
              Expect a grounded answer (uncheck to test saying &ldquo;Not enough evidence&rdquo;)
            </label>
          </div>
        </form>
      </Modal>
    </div>
  );
};
