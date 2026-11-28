/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useCallback, Suspense, lazy } from 'react';
import { AlertTriangle, X } from 'lucide-react';
import { Navbar, NavTab } from './components/ui/Navbar.tsx';
import { Workspace } from './components/workspace/Workspace.tsx';
import { OfflineBanner } from './components/ui/OfflineBanner.tsx';
import { ErrorBoundary } from './components/ui/ErrorBoundary.tsx';
import { CommandPalette } from './components/ui/CommandPalette.tsx';
import { ToastProvider } from './components/ui/Toast.tsx';
import { Button, IconButton } from './components/ui/Button.tsx';
import { useReveal } from './hooks/useReveal.ts';
import { DocumentRecord, CollectionRecord, ConversationRecord, Citation } from './types/index.ts';
import {
  getAllDocuments,
  saveDocument,
  getAllCollections,
  getAllConversations,
  getSettings,
  requestPersistentStorage,
  checkDatabaseIntegrity,
  repairDatabaseIntegrity,
  IntegrityReport,
} from './services/storage.ts';
import { fetchCloudDocuments, fetchCloudConversations } from './services/cloudSync.ts';
import { AuthProvider, useAuth } from './auth/AuthProvider.tsx';
import { RequireAuth } from './auth/RequireAuth.tsx';
import { FirebaseConfigError } from './components/auth/FirebaseConfigError.tsx';
import { isFirebaseConfigured } from './lib/firebase.ts';

// Lazy-load secondary views for optimal initial bundle performance
const DocumentLibrary = lazy(() =>
  import('./components/documents/DocumentLibrary.tsx').then((m) => ({ default: m.DocumentLibrary }))
);
const Dashboard = lazy(() =>
  import('./components/dashboard/Dashboard.tsx').then((m) => ({ default: m.Dashboard }))
);
const NotebookPage = lazy(() =>
  import('./components/notebook/NotebookPage.tsx').then((m) => ({ default: m.NotebookPage }))
);
const EvaluationPage = lazy(() =>
  import('./components/evaluation/EvaluationPage.tsx').then((m) => ({ default: m.EvaluationPage }))
);
const SettingsPage = lazy(() =>
  import('./components/settings/SettingsPage.tsx').then((m) => ({ default: m.SettingsPage }))
);
const LandingPage = lazy(() =>
  import('./components/landing/LandingPage.tsx').then((m) => ({ default: m.LandingPage }))
);

const PageShimmer: React.FC = () => (
  <div className="w-full py-8 space-y-6" aria-busy="true" aria-label="Loading page">
    <div className="space-y-2">
      <div className="h-7 bg-[var(--surface-subtle)] border border-[var(--border)] rounded-[6px] w-48 motion-safe:animate-pulse" />
      <div className="h-4 bg-[var(--surface-subtle)] rounded-[6px] w-72 max-w-full motion-safe:animate-pulse" />
    </div>
    <div className="space-y-3">
      <div className="h-24 bg-[var(--surface)] border border-[var(--border)] rounded-[8px] motion-safe:animate-pulse" />
      <div className="h-24 bg-[var(--surface)] border border-[var(--border)] rounded-[8px] motion-safe:animate-pulse" />
    </div>
  </div>
);

function AppInner() {
  useReveal();
  const { user, loading, isGuest, continueAsGuest } = useAuth();
  const [currentTab, setCurrentTab] = useState<NavTab>('dashboard');
  const [documents, setDocuments] = useState<DocumentRecord[]>([]);
  const [collections, setCollections] = useState<CollectionRecord[]>([]);
  const [conversations, setConversations] = useState<ConversationRecord[]>([]);
  const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState<boolean>(false);
  const [integrityReport, setIntegrityReport] = useState<IntegrityReport | null>(null);
  const [isRepairingIntegrity, setIsRepairingIntegrity] = useState<boolean>(false);
  const [settings, setSettings] = useState<import('./types/index.ts').SettingsState | null>(null);

  const [workspaceInitialDocId, setWorkspaceInitialDocId] = useState<string | undefined>(undefined);
  const [workspaceInitialQuestion, setWorkspaceInitialQuestion] = useState<string | undefined>(undefined);
  const [workspaceInitialQuestionToken, setWorkspaceInitialQuestionToken] = useState<number>(0);
  const [workspaceInitialCitation, setWorkspaceInitialCitation] = useState<Citation | null>(null);
  const [workspaceOpenDeskOnLoad, setWorkspaceOpenDeskOnLoad] = useState<boolean>(false);
  const [workspaceOpenDeskToken, setWorkspaceOpenDeskToken] = useState<number>(0);

  const refreshData = useCallback(async () => {
    try {
      const [docs, cols, convs] = await Promise.all([
        getAllDocuments(),
        getAllCollections(),
        getAllConversations(),
      ]);

      if (user && !isGuest) {
        try {
          const [cloudDocs, cloudConvs] = await Promise.all([
            fetchCloudDocuments(),
            fetchCloudConversations(),
          ]);

          const docMap = new Map<string, DocumentRecord>();
          if (Array.isArray(cloudDocs)) {
            for (const cd of cloudDocs) {
              const normalized = { ...cd, ownerId: cd.ownerId || user.uid };
              docMap.set(cd.id, normalized);
              saveDocument(normalized).catch(() => {});
            }
          }
          for (const d of docs) {
            if (docMap.has(d.id)) {
              const cloudDoc = docMap.get(d.id)!;
              docMap.set(d.id, { ...d, ...cloudDoc });
            } else if (!d.ownerId || d.ownerId === user.uid || d.userId === user.uid) {
              docMap.set(d.id, d);
            }
          }

          const convMap = new Map<string, ConversationRecord>();
          if (Array.isArray(cloudConvs)) {
            for (const cc of cloudConvs) {
              convMap.set(cc.id, { ...cc, userId: user.uid });
            }
          }
          for (const c of convs) {
            if (convMap.has(c.id)) {
              const cloudConv = convMap.get(c.id)!;
              convMap.set(c.id, { ...c, ...cloudConv });
            } else if (!c.userId || c.userId === user.uid) {
              convMap.set(c.id, { ...c, userId: user.uid });
            }
          }

          const mergedDocs = Array.from(docMap.values());
          const mergedConvs = Array.from(convMap.values()).sort((a, b) => b.updatedAt - a.updatedAt);
          setDocuments(mergedDocs);
          setCollections(cols);
          setConversations(mergedConvs);
          return;
        } catch (cloudErr) {
          console.warn('Could not fetch cloud documents or conversations:', cloudErr);
        }
      } else {
        const guestDocs = docs.filter((d) => !d.storagePath && (!d.ownerId || d.ownerId === 'guest'));
        setDocuments(guestDocs);
        setCollections(cols);
        setConversations(convs.filter((c) => !c.userId || c.userId === 'guest'));
        return;
      }

      setDocuments(docs);
      setCollections(cols);
      setConversations(convs);
    } catch (err) {
      console.error('Error refreshing app data:', err);
    }
  }, [user, isGuest]);

  useEffect(() => {
    refreshData();
  }, [refreshData]);

  useEffect(() => {
    checkDatabaseIntegrity()
      .then((rep) => {
        if (rep.hasIssues) {
          setIntegrityReport(rep);
        }
      })
      .catch((err) => console.warn('Integrity check skipped:', err));
  }, []);

  const handleRepairIntegrity = async () => {
    if (!integrityReport) return;
    setIsRepairingIntegrity(true);
    try {
      await repairDatabaseIntegrity(integrityReport);
      setIntegrityReport(null);
      await refreshData();
    } catch (err) {
      console.error('Integrity repair error:', err);
    } finally {
      setIsRepairingIntegrity(false);
    }
  };

  useEffect(() => {
    requestPersistentStorage().then((persisted) => {
      if (persisted) {
        console.log('DocuMind storage persistence granted.');
      }
    });

    getSettings()
      .then((s) => {
        setSettings(s);
        const root = document.documentElement;
        if (s.darkMode === 'dark') {
          root.classList.add('dark');
          root.classList.remove('light');
          root.setAttribute('data-theme', 'dark');
        } else if (s.darkMode === 'light') {
          root.classList.add('light');
          root.classList.remove('dark');
          root.setAttribute('data-theme', 'light');
        } else {
          root.classList.remove('light', 'dark');
          root.removeAttribute('data-theme');
        }
        if (s.accentTheme) {
          root.setAttribute('data-accent', s.accentTheme);
        }
        if (s.reduceMotion) {
          root.classList.add('reduce-motion');
        } else {
          root.classList.remove('reduce-motion');
        }
      })
      .catch(console.error);
  }, []);

  useEffect(() => {
    const hasProcessing = documents.some((d) => d.status === 'Processing');
    if (!hasProcessing) return;

    const interval = setInterval(() => {
      refreshData();
    }, 2000);

    return () => clearInterval(interval);
  }, [documents, refreshData]);

  const handleTabChange = useCallback(
    (tab: NavTab) => {
      if (tab === currentTab) return;
      setCurrentTab(tab);
    },
    [currentTab]
  );

  // Global Keyboard Shortcuts (Cmd+K, /, Esc, and "g w" / "g d" chords)
  useEffect(() => {
    let pendingGKey = false;
    let gKeyTimeout: ReturnType<typeof setTimeout> | null = null;

    const handleKeyDown = (e: KeyboardEvent) => {
      const targetTag = (e.target as HTMLElement)?.tagName;
      const isInput =
        ['INPUT', 'TEXTAREA', 'SELECT'].includes(targetTag) ||
        (e.target as HTMLElement)?.isContentEditable;

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsCommandPaletteOpen((prev) => !prev);
        return;
      }

      if (e.key === 'Escape') {
        setIsCommandPaletteOpen(false);
        pendingGKey = false;
        return;
      }

      if (isInput) return;

      if (e.key === '/') {
        e.preventDefault();
        setIsCommandPaletteOpen(true);
        return;
      }

      if (e.key.toLowerCase() === 'g' && !pendingGKey) {
        pendingGKey = true;
        if (gKeyTimeout) clearTimeout(gKeyTimeout);
        gKeyTimeout = setTimeout(() => {
          pendingGKey = false;
        }, 1200);
        return;
      }

      if (pendingGKey) {
        pendingGKey = false;
        if (gKeyTimeout) clearTimeout(gKeyTimeout);
        if (e.key.toLowerCase() === 'w') {
          e.preventDefault();
          handleTabChange('workspace');
          return;
        } else if (e.key.toLowerCase() === 'd') {
          e.preventDefault();
          handleTabChange('documents');
          return;
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      if (gKeyTimeout) clearTimeout(gKeyTimeout);
    };
  }, [handleTabChange]);

  const jumpToLandmark = (targetId: string, preferredTab?: NavTab) => {
    if (preferredTab && currentTab !== preferredTab) {
      setCurrentTab(preferredTab);
      requestAnimationFrame(() => {
        setTimeout(() => {
          const el = document.getElementById(targetId) || document.getElementById('main-content');
          el?.focus();
          el?.scrollIntoView({ block: 'start' });
        }, 50);
      });
      return;
    }
    const el = document.getElementById(targetId) || document.getElementById('main-content');
    el?.focus();
    el?.scrollIntoView({ block: 'start' });
  };

  const handleOpenDocumentInWorkspace = (docId: string) => {
    setWorkspaceInitialDocId(docId);
    setWorkspaceInitialQuestion(undefined);
    setWorkspaceInitialCitation(null);
    setWorkspaceOpenDeskOnLoad(false);
    setWorkspaceOpenDeskToken(Date.now());
    handleTabChange('workspace');
  };

  const handleAskQuestionInWorkspace = (docId: string, question: string) => {
    setWorkspaceInitialDocId(docId);
    setWorkspaceInitialQuestion(question);
    setWorkspaceInitialQuestionToken(Date.now());
    setWorkspaceInitialCitation(null);
    setWorkspaceOpenDeskOnLoad(false);
    handleTabChange('workspace');
  };

  const handleOpenInReadingDesk = (docId: string) => {
    setWorkspaceInitialDocId(docId);
    setWorkspaceInitialQuestion(undefined);
    setWorkspaceInitialCitation(null);
    setWorkspaceOpenDeskOnLoad(true);
    setWorkspaceOpenDeskToken(Date.now());
    handleTabChange('workspace');
  };

  const handleOpenCitationInWorkspace = (docId: string, pageNumber: number) => {
    setWorkspaceInitialDocId(docId);
    setWorkspaceOpenDeskOnLoad(true);
    setWorkspaceInitialCitation({
      marker: 1,
      chunkId: '',
      documentId: docId,
      documentName: documents.find((d) => d.id === docId)?.name || 'Document',
      pageNumber,
      quote: '',
      verified: true,
      passageText: '',
      similarity: 1.0,
    });
    handleTabChange('workspace');
  };

  const handleDocumentDeleted = useCallback(
    (docId: string) => {
      if (workspaceInitialDocId === docId) {
        setWorkspaceInitialDocId(undefined);
      }
      setDocuments((prev) => prev.filter((d) => d.id !== docId));
    },
    [workspaceInitialDocId]
  );

  if (!isFirebaseConfigured && !user && !isGuest && !loading) {
    return <FirebaseConfigError onContinueAsGuest={continueAsGuest} />;
  }

  const isWorkspace = currentTab === 'workspace';

  return (
    <RequireAuth
      currentTabName={currentTab}
      autoSignOutMinutes={settings?.autoSignOutMinutes ?? 30}
      onLoginSuccess={() => {
        if (currentTab === 'landing') {
          handleTabChange('workspace');
        }
      }}
    >
      <div
        className={`w-full flex flex-col bg-[var(--canvas)] font-sans text-[var(--text)] antialiased selection:bg-[var(--accent-soft)] selection:text-[var(--text)] ${
          isWorkspace ? 'ws-desktop-lock' : 'min-h-screen'
        }`}
      >
        <div className="skip-links">
          <a
            href="#documents-section"
            className="skip-link"
            onClick={(e) => {
              e.preventDefault();
              jumpToLandmark(
                'documents-section',
                currentTab === 'workspace' ? 'workspace' : 'documents'
              );
            }}
          >
            Documents
          </a>
          <a
            href="#answer-section"
            className="skip-link"
            onClick={(e) => {
              e.preventDefault();
              jumpToLandmark('answer-section', 'workspace');
            }}
          >
            Answer
          </a>
          <a
            href="#sources-section"
            className="skip-link"
            onClick={(e) => {
              e.preventDefault();
              jumpToLandmark('sources-section', 'workspace');
            }}
          >
            Sources
          </a>
        </div>

        <OfflineBanner />

        <Navbar
          currentTab={currentTab}
          onTabChange={handleTabChange}
          documents={documents}
          onOpenCommandPalette={() => setIsCommandPaletteOpen(true)}
        />

        {integrityReport && integrityReport.hasIssues && (
          <div className="w-full max-w-[1440px] mx-auto px-4 pt-3 shrink-0">
            <div className="bg-[var(--surface)] border border-[var(--border-strong)] rounded-[8px] px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs text-[var(--text)]">
              <div className="flex items-center gap-2 min-w-0">
                <AlertTriangle size={15} className="text-[var(--warning)] shrink-0" aria-hidden="true" />
                <span className="font-semibold">Storage check:</span>
                <span>
                  Found{' '}
                  {[
                    integrityReport.orphanChunksCount > 0 &&
                      `${integrityReport.orphanChunksCount} unused passages`,
                    integrityReport.emptyDocIds.length > 0 &&
                      `${integrityReport.emptyDocIds.length} empty documents`,
                    integrityReport.missingBlobDocIds.length > 0 &&
                      `${integrityReport.missingBlobDocIds.length} missing PDF files`,
                  ]
                    .filter(Boolean)
                    .join(', ')}
                  .
                </span>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  variant="primary"
                  size="sm"
                  onClick={handleRepairIntegrity}
                  isLoading={isRepairingIntegrity}
                >
                  Repair storage
                </Button>
                <IconButton
                  onClick={() => setIntegrityReport(null)}
                  aria-label="Dismiss storage notice"
                  size="sm"
                >
                  <X size={14} />
                </IconButton>
              </div>
            </div>
          </div>
        )}

        <main
          id="main-content"
          tabIndex={-1}
          className={`flex-1 w-full focus:outline-hidden ${
            isWorkspace
              ? 'max-w-[1600px] mx-auto px-3 sm:px-4 pb-3 min-h-0 flex flex-col'
              : 'min-h-0'
          }`}
        >
          {isWorkspace ? (
            <ErrorBoundary pageName="Workspace">
              <Workspace
                key="workspace"
                documents={documents}
                collections={collections}
                initialDocumentId={workspaceInitialDocId}
                initialQuestion={workspaceInitialQuestion}
                initialQuestionToken={workspaceInitialQuestionToken}
                initialCitation={workspaceInitialCitation}
                openDeskOnLoad={workspaceOpenDeskOnLoad}
                openDeskToken={workspaceOpenDeskToken}
                onNavigateToNotebook={() => handleTabChange('notebook')}
                onNavigateToDocuments={() => handleTabChange('documents')}
              />
            </ErrorBoundary>
          ) : (
            <div className="pg" key={currentTab}>
              <div className="pg-inner">
                {currentTab === 'landing' && (
                  <ErrorBoundary pageName="Welcome">
                    <Suspense fallback={<PageShimmer />}>
                      <LandingPage
                        onStartResearching={() => handleTabChange('workspace')}
                        onExploreFeatures={() => handleTabChange('documents')}
                      />
                    </Suspense>
                  </ErrorBoundary>
                )}

                {currentTab === 'dashboard' && (
                  <ErrorBoundary pageName="Dashboard">
                    <Suspense fallback={<PageShimmer />}>
                      <Dashboard
                        documents={documents}
                        conversations={conversations}
                        onNavigate={(tab) => handleTabChange(tab as NavTab)}
                        onOpenDocument={handleOpenDocumentInWorkspace}
                        onOpenInReadingDesk={handleOpenInReadingDesk}
                        onRefresh={refreshData}
                      />
                    </Suspense>
                  </ErrorBoundary>
                )}

                {currentTab === 'documents' && (
                  <ErrorBoundary pageName="Documents">
                    <Suspense fallback={<PageShimmer />}>
                      <DocumentLibrary
                        documents={documents}
                        collections={collections}
                        onRefresh={refreshData}
                        onOpenDocumentInWorkspace={handleOpenDocumentInWorkspace}
                        onAskQuestionInWorkspace={handleAskQuestionInWorkspace}
                        onOpenInReadingDesk={handleOpenInReadingDesk}
                        onDeleteDocument={handleDocumentDeleted}
                      />
                    </Suspense>
                  </ErrorBoundary>
                )}

                {currentTab === 'notebook' && (
                  <ErrorBoundary pageName="Notebook">
                    <Suspense fallback={<PageShimmer />}>
                      <NotebookPage
                        onOpenCitation={handleOpenCitationInWorkspace}
                        onNavigateToWorkspace={() => handleTabChange('workspace')}
                      />
                    </Suspense>
                  </ErrorBoundary>
                )}

                {currentTab === 'evaluation' && (
                  <ErrorBoundary pageName="Evaluation">
                    <Suspense fallback={<PageShimmer />}>
                      <EvaluationPage documents={documents} />
                    </Suspense>
                  </ErrorBoundary>
                )}

                {currentTab === 'settings' && (
                  <ErrorBoundary pageName="Settings">
                    <Suspense fallback={<PageShimmer />}>
                      <SettingsPage onRefreshData={refreshData} />
                    </Suspense>
                  </ErrorBoundary>
                )}
              </div>
            </div>
          )}
        </main>

        <CommandPalette
          isOpen={isCommandPaletteOpen}
          onClose={() => setIsCommandPaletteOpen(false)}
          onNavigate={handleTabChange}
          onTriggerUpload={() => {
            handleTabChange('documents');
          }}
        />
      </div>
    </RequireAuth>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <ToastProvider>
        <AppInner />
      </ToastProvider>
    </AuthProvider>
  );
}
