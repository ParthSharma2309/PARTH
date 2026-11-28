import React, { useState, useEffect, useRef } from 'react';
import {
  Trash2,
  Download,
  Upload,
  Layers,
  Cpu,
  Palette,
  Check,
  HardDrive,
  ShieldAlert,
  AlertTriangle,
  Wrench,
  RefreshCw,
  LogOut,
  Mail,
  KeyRound,
  Copy,
  Laptop,
  Clock,
  Info,
  ChevronDown,
} from 'lucide-react';
import { useAuth } from '../../auth/AuthProvider.tsx';
import { SettingsState } from '../../types/index.ts';
import { MODEL_CONFIG, getModelSimilarityThreshold } from '../../config/models.ts';
import {
  getSettings,
  saveSettings,
  getStorageEstimate,
  StorageEstimateInfo,
  exportBackupFile,
  parseBackupFile,
  BackupFileSummary,
  importBackupData,
  clearChats,
  clearEvaluationHistory,
  clearAllExceptSettings,
  fullReset,
  checkDatabaseIntegrity,
  repairDatabaseIntegrity,
  IntegrityReport,
} from '../../services/storage.ts';
import { calibrateThresholdForModel } from '../../services/calibration.ts';
import { useToast } from '../ui/Toast.tsx';
import { Button } from '../ui/Button.tsx';
import { Input, Select } from '../ui/Input.tsx';
import { Modal } from '../ui/Modal.tsx';
import { StatusBadge } from '../ui/Badge.tsx';

interface SettingsPageProps {
  onRefreshData: () => void;
}

interface GranularClearActionConfig {
  id: 'chats' | 'evals' | 'allExceptSettings' | 'fullReset';
  title: string;
  description: string;
  confirmLabel: string;
  action: () => Promise<{ undo: () => Promise<void> }>;
  successMessage: string;
}

export const SettingsPage: React.FC<SettingsPageProps> = ({ onRefreshData }) => {
  const [settings, setSettings] = useState<SettingsState | null>(null);
  const [storageInfo, setStorageInfo] = useState<StorageEstimateInfo | null>(null);
  const [integrityReport, setIntegrityReport] = useState<IntegrityReport | null>(null);

  const [isCalibrating, setIsCalibrating] = useState<boolean>(false);
  const [calibrationProgress, setCalibrationProgress] = useState<string>('');
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [isImporting, setIsImporting] = useState<boolean>(false);
  const [isCheckingIntegrity, setIsCheckingIntegrity] = useState<boolean>(false);
  const [isRepairingIntegrity, setIsRepairingIntegrity] = useState<boolean>(false);
  const [showAdvanced, setShowAdvanced] = useState<boolean>(false);

  const [pendingBackupSummary, setPendingBackupSummary] = useState<BackupFileSummary | null>(null);
  const [activeClearAction, setActiveClearAction] = useState<GranularClearActionConfig | null>(null);
  const [isExecutingClear, setIsExecutingClear] = useState<boolean>(false);

  const { user, isGuest, signOut, sendVerification, upgradeGuestAccount } = useAuth();
  const [showUpgradeModal, setShowUpgradeModal] = useState(false);
  const [upgradeEmail, setUpgradeEmail] = useState('');
  const [upgradePassword, setUpgradePassword] = useState('');
  const [upgradeName, setUpgradeName] = useState('');
  const [isUpgrading, setIsUpgrading] = useState(false);
  const [showSecurityRules, setShowSecurityRules] = useState(false);
  const [copiedRules, setCopiedRules] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const { showToast } = useToast();

  useEffect(() => {
    loadSettingsAndDiagnostics();
  }, []);

  const loadSettingsAndDiagnostics = async () => {
    try {
      const [s, est, rep] = await Promise.all([
        getSettings(),
        getStorageEstimate(),
        checkDatabaseIntegrity(),
      ]);
      setSettings(s);
      setStorageInfo(est);
      setIntegrityReport(rep);
      applyTheme(s.darkMode);
      if (s.accentTheme) {
        applyAccent(s.accentTheme);
      }
      applyReduceMotion(Boolean(s.reduceMotion));
    } catch (err) {
      console.error('Failed to load settings & diagnostics:', err);
    }
  };

  const applyTheme = (theme: 'light' | 'dark' | 'system') => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
      root.classList.remove('light');
      root.dataset.theme = 'dark';
    } else if (theme === 'light') {
      root.classList.add('light');
      root.classList.remove('dark');
      root.dataset.theme = 'light';
    } else {
      root.classList.remove('light', 'dark');
      delete root.dataset.theme;
    }
  };

  const applyAccent = (accent: 'sunset' | 'ocean' | 'forest') => {
    document.documentElement.dataset.accent = accent;
  };

  const applyReduceMotion = (reduce: boolean) => {
    if (reduce) {
      document.documentElement.classList.add('reduce-motion');
    } else {
      document.documentElement.classList.remove('reduce-motion');
    }
  };

  const updateSetting = async <K extends keyof SettingsState>(
    key: K,
    val: SettingsState[K]
  ) => {
    if (!settings) return;
    const updated = { ...settings, [key]: val };
    setSettings(updated);
    if (key === 'reduceMotion') {
      applyReduceMotion(Boolean(val));
    }
    await saveSettings(updated);
  };

  const handleEmbeddingModelChange = async (newModel: string) => {
    if (!settings) return;
    const cleanModel = newModel.replace(/^models\//, '');
    const modelTh =
      settings.similarityThresholds?.[cleanModel] ??
      settings.similarityThresholds?.[newModel] ??
      getModelSimilarityThreshold(newModel);

    const updatedThresholds = {
      ...(settings.similarityThresholds || MODEL_CONFIG.similarityThresholds),
      [newModel]: modelTh,
      [cleanModel]: modelTh,
    };

    const updated: SettingsState = {
      ...settings,
      embeddingModel: newModel,
      similarityThreshold: modelTh,
      similarityThresholds: updatedThresholds,
    };
    setSettings(updated);
    await saveSettings(updated);
    showToast({
      message: `Search model set to ${newModel} (threshold ${modelTh.toFixed(2)})`,
      type: 'info',
    });
  };

  const handleThresholdChange = async (val: number) => {
    if (!settings) return;
    const cleanModel = settings.embeddingModel.replace(/^models\//, '');
    const updatedThresholds = {
      ...(settings.similarityThresholds || MODEL_CONFIG.similarityThresholds),
      [settings.embeddingModel]: val,
      [cleanModel]: val,
    };
    const updated: SettingsState = {
      ...settings,
      similarityThreshold: val,
      similarityThresholds: updatedThresholds,
    };
    setSettings(updated);
    await saveSettings(updated);
  };

  const handleCalibrateThreshold = async () => {
    if (!settings) return;
    setIsCalibrating(true);
    setCalibrationProgress('Starting calibration probes...');
    try {
      const res = await calibrateThresholdForModel(settings.embeddingModel, (curr, total) => {
        setCalibrationProgress(`Evaluating probe ${curr}/${total}...`);
      });
      const cleanModel = settings.embeddingModel.replace(/^models\//, '');
      const updatedThresholds = {
        ...(settings.similarityThresholds || MODEL_CONFIG.similarityThresholds),
        [settings.embeddingModel]: res.suggestedThreshold,
        [cleanModel]: res.suggestedThreshold,
      };
      const updated: SettingsState = {
        ...settings,
        similarityThreshold: res.suggestedThreshold,
        similarityThresholds: updatedThresholds,
      };
      setSettings(updated);
      await saveSettings(updated);
      showToast({
        message: `Calibrated threshold for ${settings.embeddingModel}: ${res.suggestedThreshold.toFixed(2)}`,
        type: 'success',
      });
    } catch (err: any) {
      showToast({ message: `Calibration failed: ${err.message}`, type: 'error' });
    } finally {
      setIsCalibrating(false);
      setCalibrationProgress('');
    }
  };

  const handleAccentChange = (accent: 'sunset' | 'ocean' | 'forest') => {
    applyAccent(accent);
    updateSetting('accentTheme', accent);
    showToast({ message: 'Accent palette updated', type: 'success' });
  };

  const handleThemeToggle = () => {
    if (!settings) return;
    const nextTheme = settings.darkMode === 'dark' ? 'light' : 'dark';
    applyTheme(nextTheme);
    updateSetting('darkMode', nextTheme);
  };

  const handleExportBackup = async () => {
    setIsExporting(true);
    try {
      const { blob, fileName } = await exportBackupFile();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      showToast({
        message: `Backup exported (${(blob.size / 1024).toFixed(1)} KB)`,
        type: 'success',
      });
    } catch (err: any) {
      showToast({ message: `Export failed: ${err.message}`, type: 'error' });
    } finally {
      setIsExporting(false);
    }
  };

  const handleBackupFileChosen = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      const summary = await parseBackupFile(file);
      setPendingBackupSummary(summary);
    } catch (err: any) {
      showToast({ message: `Backup parse error: ${err.message}`, type: 'error' });
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleExecuteImport = async (mode: 'merge' | 'replace') => {
    if (!pendingBackupSummary) return;
    setIsImporting(true);
    try {
      const counts = await importBackupData(pendingBackupSummary.data, mode);
      setPendingBackupSummary(null);
      await loadSettingsAndDiagnostics();
      onRefreshData();
      showToast({
        message: `Backup ${mode === 'replace' ? 'restored' : 'merged'} (${counts.documents} docs, ${counts.chunks} passages, ${counts.messages} msgs)`,
        type: 'success',
      });
    } catch (err: any) {
      showToast({ message: `Import error: ${err.message}`, type: 'error' });
    } finally {
      setIsImporting(false);
    }
  };

  const handleExecuteClearAction = async () => {
    if (!activeClearAction) return;
    setIsExecutingClear(true);
    try {
      const result = await activeClearAction.action();
      const successMsg = activeClearAction.successMessage;
      setActiveClearAction(null);
      await loadSettingsAndDiagnostics();
      onRefreshData();

      showToast({
        message: successMsg,
        type: 'info',
        duration: 5000,
        undoAction: async () => {
          await result.undo();
          await loadSettingsAndDiagnostics();
          onRefreshData();
          showToast({ message: 'Action undone and data restored.', type: 'success' });
        },
      });
    } catch (err: any) {
      showToast({ message: `Failed: ${err.message}`, type: 'error' });
    } finally {
      setIsExecutingClear(false);
    }
  };

  const handleCheckIntegrity = async () => {
    setIsCheckingIntegrity(true);
    try {
      const rep = await checkDatabaseIntegrity();
      setIntegrityReport(rep);
      showToast({
        message: rep.hasIssues
          ? `Storage check found ${rep.orphanChunksCount} unused passages and ${rep.emptyDocIds.length} empty docs.`
          : 'Storage check complete: all records are consistent.',
        type: rep.hasIssues ? 'error' : 'success',
      });
    } catch (err: any) {
      showToast({ message: `Storage check failed: ${err.message}`, type: 'error' });
    } finally {
      setIsCheckingIntegrity(false);
    }
  };

  const handleRepairIntegrity = async () => {
    setIsRepairingIntegrity(true);
    try {
      const res = await repairDatabaseIntegrity(integrityReport || undefined);
      const rep = await checkDatabaseIntegrity();
      setIntegrityReport(rep);
      await loadSettingsAndDiagnostics();
      onRefreshData();
      showToast({
        message: `Repaired ${res.repairedCount} storage entries.`,
        type: 'success',
      });
    } catch (err: any) {
      showToast({ message: `Repair failed: ${err.message}`, type: 'error' });
    } finally {
      setIsRepairingIntegrity(false);
    }
  };

  const handleUpgradeGuest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!upgradeEmail || !upgradePassword) {
      showToast({ message: 'Email and password are required to upgrade.', type: 'error' });
      return;
    }
    if (upgradePassword.length < 6) {
      showToast({ message: 'Password must be at least 6 characters.', type: 'error' });
      return;
    }

    setIsUpgrading(true);
    try {
      await upgradeGuestAccount(upgradeEmail.trim(), upgradePassword, upgradeName.trim() || undefined);
      setShowUpgradeModal(false);
      showToast({
        message: 'Account created and local study data migrated.',
        type: 'success',
      });
      onRefreshData();
    } catch (err: any) {
      showToast({ message: `Upgrade failed: ${err.message}`, type: 'error' });
    } finally {
      setIsUpgrading(false);
    }
  };

  const handleResendVerificationEmail = async () => {
    try {
      await sendVerification();
      showToast({ message: 'Verification email sent. Check your inbox.', type: 'success' });
    } catch (err: any) {
      showToast({ message: `Failed to send email: ${err.message}`, type: 'error' });
    }
  };

  if (!settings) return null;

  const isDeveloperMode =
    typeof window !== 'undefined' &&
    (window.localStorage.getItem('documind_developer_mode') === 'true' ||
      new URLSearchParams(window.location.search).get('dev') === '1');

  return (
    <div className="w-full max-w-[820px] space-y-10 pb-16 text-[var(--text)]">
      {/* Page Header */}
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-[var(--border)]">
        <div>
          <h1 className="font-display font-semibold text-[var(--text)] leading-[1.2] tracking-[-0.01em]">
            Settings
          </h1>
          <p className="text-sm text-[var(--text-muted)] mt-1">
            Appearance, answer behavior, privacy, account, and backups.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <input
            type="file"
            ref={fileInputRef}
            onChange={handleBackupFileChosen}
            accept=".json.gz,.gz,.json"
            className="hidden"
          />
          <Button
            variant="secondary"
            size="sm"
            onClick={() => fileInputRef.current?.click()}
            leftIcon={<Upload size={14} />}
          >
            Import Backup
          </Button>
          <Button
            variant="primary"
            size="sm"
            onClick={handleExportBackup}
            disabled={isExporting}
            isLoading={isExporting}
            leftIcon={!isExporting ? <Download size={14} /> : undefined}
          >
            {isExporting ? 'Exporting...' : 'Export Backup'}
          </Button>
        </div>
      </header>

      {/* Section 1: Appearance */}
      <section aria-labelledby="settings-appearance" className="space-y-5 pb-8 border-b border-[var(--border)]">
        <div className="flex items-center gap-2">
          <Palette size={18} className="text-[var(--accent)]" aria-hidden="true" />
          <h2 id="settings-appearance" className="text-lg font-semibold text-[var(--text)]">
            Appearance
          </h2>
        </div>

        <div className="space-y-3">
          <div>
            <span className="font-semibold text-sm block text-[var(--text)]">Accent color</span>
            <p className="text-xs text-[var(--text-muted)]">
              Choose the ink color used for primary buttons, links, and active citations.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            {[
              { id: 'sunset' as const, label: 'Study Vermilion', color: '#E34A2B' },
              { id: 'ocean' as const, label: 'Deep Slate', color: '#145A88' },
              { id: 'forest' as const, label: 'Botanical Green', color: '#17694D' },
            ].map((swatch) => {
              const selected =
                swatch.id === 'sunset'
                  ? settings.accentTheme === 'sunset' || !settings.accentTheme
                  : settings.accentTheme === swatch.id;
              return (
                <button
                  key={swatch.id}
                  type="button"
                  onClick={() => handleAccentChange(swatch.id)}
                  aria-label={`Select ${swatch.label} accent`}
                  aria-pressed={selected}
                  className={`inline-flex items-center gap-2 min-h-[40px] px-3 py-1.5 rounded-[6px] border text-xs font-medium cursor-pointer transition-colors ${
                    selected
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--text)] font-semibold'
                      : 'border-[var(--border)] bg-[var(--surface)] text-[var(--text-muted)] hover:border-[var(--border-strong)]'
                  }`}
                >
                  <span
                    className="w-4 h-4 rounded-[4px] inline-flex items-center justify-center shrink-0"
                    style={{ background: swatch.color }}
                    aria-hidden="true"
                  >
                    {selected && <Check size={11} className="text-white" />}
                  </span>
                  <span>{swatch.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex items-center justify-between gap-4 pt-4 border-t border-[var(--border)]">
          <div>
            <span className="font-semibold text-sm block text-[var(--text)]">Dark theme</span>
            <p className="text-xs text-[var(--text-muted)]">
              Switch between warm paper light mode and charcoal desk dark mode.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={settings.darkMode === 'dark'}
            onClick={handleThemeToggle}
            className={`tg2 ${settings.darkMode === 'dark' ? 'on' : ''}`}
            aria-label="Toggle Dark Theme"
          >
            <div className="tg2-knob" />
          </button>
        </div>

        <div className="flex items-center justify-between gap-4 pt-4 border-t border-[var(--border)]">
          <div>
            <span className="font-semibold text-sm block text-[var(--text)]">Reduce motion</span>
            <p className="text-xs text-[var(--text-muted)]">
              Minimize transitions and animated state indicators across pages.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={Boolean(settings.reduceMotion)}
            onClick={() => updateSetting('reduceMotion', !settings.reduceMotion)}
            className={`tg2 ${settings.reduceMotion ? 'on' : ''}`}
            aria-label="Toggle Reduce Motion"
          >
            <div className="tg2-knob" />
          </button>
        </div>
      </section>

      {/* Section 2: Answer Behavior */}
      <section aria-labelledby="settings-behavior" className="space-y-4 pb-8 border-b border-[var(--border)]">
        <div className="flex items-center gap-2">
          <Layers size={18} className="text-[var(--accent-ink)]" aria-hidden="true" />
          <h2 id="settings-behavior" className="text-lg font-semibold text-[var(--text)]">
            Answer behavior
          </h2>
        </div>

        <div className="rounded-[8px] border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="text-sm font-semibold text-[var(--text)] block">
                Source-verified citations &amp; abstention
              </span>
              <p className="text-xs text-[var(--text-muted)] mt-0.5 leading-relaxed">
                DocuMind checks every citation quote against extracted PDF pages and declines to
                answer when matching passages fall below your relevance threshold.
              </p>
            </div>
            <span className="font-mono text-xs font-semibold text-[var(--accent-ink)] px-2.5 py-1 rounded-[6px] bg-[var(--accent-soft)] tabular-nums shrink-0">
              Threshold {(settings.similarityThreshold ?? 0.45).toFixed(2)}
            </span>
          </div>
          <p className="text-xs text-[var(--text-muted)]">
            To calibrate the threshold or switch generation models, expand{' '}
            <button
              type="button"
              onClick={() => setShowAdvanced(true)}
              className="text-[var(--accent-ink)] font-semibold underline underline-offset-2 bg-transparent border-0 p-0 cursor-pointer"
            >
              Advanced
            </button>{' '}
            below.
          </p>
        </div>
      </section>

      {/* Section 3: Document Processing */}
      <section aria-labelledby="settings-processing" className="space-y-5 pb-8 border-b border-[var(--border)]">
        <div className="flex items-center gap-2">
          <HardDrive size={18} className="text-[var(--accent-ink)]" aria-hidden="true" />
          <h2 id="settings-processing" className="text-lg font-semibold text-[var(--text)]">
            Document processing
          </h2>
        </div>

        <div className="rounded-[8px] border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="text-sm font-semibold text-[var(--text)]">Browser document storage</span>
            </div>
            <StatusBadge
              status={storageInfo?.isPersisted ? 'Ready' : 'Preparing'}
              size="sm"
            />
          </div>

          <p className="text-xs text-[var(--text-muted)] leading-relaxed">
            Accepts PDFs and scanned PDFs up to 50 MB each. Scanned pages can be processed with OCR
            directly from Documents.
          </p>

          {storageInfo?.isHighUsage && (
            <div className="p-3 bg-[var(--danger-soft)] border border-[color-mix(in_srgb,var(--danger)_35%,transparent)] rounded-[6px] flex items-center gap-2.5 text-xs text-[var(--danger)]">
              <AlertTriangle size={15} className="shrink-0" aria-hidden="true" />
              <span>
                Browser storage is at {storageInfo.usagePercent}% capacity. Export a backup and
                remove unused PDFs.
              </span>
            </div>
          )}

          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[var(--text-muted)]">
                Used <strong className="text-[var(--text)]">{storageInfo?.usageMB || 0} MB</strong>{' '}
                of{' '}
                <strong className="text-[var(--text)]">
                  {storageInfo
                    ? storageInfo.quotaMB > 1024
                      ? `${(storageInfo.quotaMB / 1024).toFixed(1)} GB`
                      : `${storageInfo.quotaMB} MB`
                    : 'Calculating...'}
                </strong>
              </span>
              <span className="font-mono font-semibold text-[var(--accent-ink)] tabular-nums">
                {storageInfo?.usagePercent || 0}%
              </span>
            </div>
            <div className="w-full h-2.5 bg-[var(--surface-subtle)] rounded-[4px] overflow-hidden border border-[var(--border)]">
              <div
                className={`h-full transition-all duration-300 ${
                  storageInfo?.isHighUsage
                    ? 'bg-[var(--danger)]'
                    : storageInfo?.usagePercent && storageInfo.usagePercent > 50
                    ? 'bg-[var(--warning)]'
                    : 'bg-[var(--accent)]'
                }`}
                style={{ width: `${Math.min(100, Math.max(0, storageInfo?.usagePercent || 0))}%` }}
              />
            </div>
          </div>
        </div>
      </section>

      {/* Section 4: Privacy & Account */}
      <section aria-labelledby="settings-account" className="space-y-5 pb-8 border-b border-[var(--border)]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="settings-account" className="text-lg font-semibold text-[var(--text)]">
            Privacy &amp; Account
          </h2>
          {isGuest ? (
            <span className="text-xs font-semibold px-2.5 py-1 rounded-[6px] border border-[color-mix(in_srgb,var(--warning)_35%,transparent)] bg-[var(--warning-soft)] text-[var(--warning)] inline-flex items-center gap-1.5">
              <Laptop size={13} aria-hidden="true" />
              <span>Stored on this device</span>
            </span>
          ) : user?.emailVerified ? (
            <span className="text-xs font-semibold px-2.5 py-1 rounded-[6px] border border-[color-mix(in_srgb,var(--success)_35%,transparent)] bg-[var(--success-soft)] text-[var(--success)] inline-flex items-center gap-1.5">
              <Check size={13} aria-hidden="true" />
              <span>Synced</span>
            </span>
          ) : (
            <span className="text-xs font-semibold px-2.5 py-1 rounded-[6px] border border-[color-mix(in_srgb,var(--warning)_35%,transparent)] bg-[var(--warning-soft)] text-[var(--warning)] inline-flex items-center gap-1.5">
              <AlertTriangle size={13} aria-hidden="true" />
              <span>Email verification pending</span>
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="p-4 rounded-[8px] bg-[var(--surface)] border border-[var(--border)] flex flex-col justify-between gap-4">
            <div className="space-y-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-[var(--accent)] text-[var(--on-accent)] font-semibold flex items-center justify-center text-sm shrink-0">
                  {isGuest ? (
                    <Laptop size={18} aria-hidden="true" />
                  ) : (
                    (user?.displayName || user?.email || 'U').charAt(0).toUpperCase()
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <h3 className="text-sm font-semibold text-[var(--text)] truncate">
                    {user?.displayName || (isGuest ? 'Guest Session' : user?.email?.split('@')[0])}
                  </h3>
                  <p className="text-xs text-[var(--text-muted)] truncate">
                    {user?.email || 'Local device storage'}
                  </p>
                </div>
              </div>

              {isGuest && (
                <div className="pt-3 border-t border-[var(--border)] space-y-2.5">
                  <p className="text-xs text-[var(--text-muted)] leading-relaxed">
                    Guest readings stay on this browser. Create an account to keep them synced
                    across devices.
                  </p>
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => setShowUpgradeModal(true)}
                    className="w-full justify-center"
                  >
                    Create Account &amp; Sync Data
                  </Button>
                </div>
              )}

              {!isGuest && !user?.emailVerified && (
                <div className="pt-3 border-t border-[var(--border)] space-y-2.5">
                  <p className="text-xs text-[var(--warning)]">
                    Verify your email address to enable multi-device cloud sync.
                  </p>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={handleResendVerificationEmail}
                    leftIcon={<Mail size={14} />}
                  >
                    Resend Verification Link
                  </Button>
                </div>
              )}
            </div>

            <div className="pt-3 border-t border-[var(--border)] flex justify-end">
              <Button
                variant="danger"
                size="sm"
                onClick={() => signOut()}
                leftIcon={<LogOut size={14} />}
              >
                Sign Out
              </Button>
            </div>
          </div>

          <div className="p-4 rounded-[8px] bg-[var(--surface)] border border-[var(--border)] flex flex-col justify-between gap-4">
            <div className="space-y-1.5">
              <div className="flex items-center gap-2">
                <Clock size={16} className="text-[var(--accent)]" aria-hidden="true" />
                <h3 className="text-sm font-semibold text-[var(--text)]">
                  Inactivity auto sign-out
                </h3>
              </div>
              <p className="text-xs text-[var(--text-muted)] leading-relaxed">
                Automatically ends your session after an idle period with a 60-second warning.
              </p>
            </div>

            <Select
              label="Idle timeout"
              value={settings.autoSignOutMinutes ?? 30}
              onChange={(e) => {
                const mins = parseInt(e.target.value, 10);
                const updated = { ...settings, autoSignOutMinutes: mins };
                setSettings(updated);
                saveSettings(updated);
                showToast({
                  message:
                    mins === 0 ? 'Auto sign-out disabled.' : `Auto sign-out set to ${mins} minutes.`,
                  type: 'success',
                });
              }}
            >
              <option value={15}>15 minutes</option>
              <option value={30}>30 minutes (Default)</option>
              <option value={60}>60 minutes</option>
              <option value={0}>Disabled (Never)</option>
            </Select>
          </div>
        </div>
      </section>

      {/* Section 4: Advanced Technical Controls (Collapsed by Default) */}
      <section aria-labelledby="settings-advanced" className="pb-8 border-b border-[var(--border)]">
        <button
          type="button"
          id="settings-advanced"
          aria-expanded={showAdvanced}
          onClick={() => setShowAdvanced((prev) => !prev)}
          className="w-full min-h-[44px] flex items-center justify-between gap-3 py-2 text-left cursor-pointer focus-visible:outline-2 focus-visible:outline-[var(--focus)] rounded-[6px]"
        >
          <div>
            <span className="text-lg font-semibold text-[var(--text)] block">Advanced</span>
            <span className="text-xs text-[var(--text-muted)]">
              Embedding model, relevance threshold calibration, reasoning model, and storage diagnostics
            </span>
          </div>
          <ChevronDown
            size={18}
            className={`text-[var(--text-muted)] transition-transform shrink-0 ${
              showAdvanced ? 'rotate-180' : ''
            }`}
            aria-hidden="true"
          />
        </button>

        {showAdvanced && (
          <div className="mt-5 space-y-6 pt-4 border-t border-[var(--border)]">
            <div className="rounded-[8px] border border-[var(--border)] bg-[var(--surface)] p-5 space-y-5">
              <Select
                label="Embedding Model"
                helperText="Vector model used to match questions to document passages."
                value={settings.embeddingModel}
                onChange={(e) => handleEmbeddingModelChange(e.target.value)}
              >
                {MODEL_CONFIG.supportedEmbeddingModels.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </Select>

              <div className="pt-4 border-t border-[var(--border)] space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <span className="font-semibold text-sm block text-[var(--text)]">
                      Abstention Relevance Threshold ({settings.embeddingModel})
                    </span>
                    <p className="text-xs text-[var(--text-muted)]">
                      Minimum passage match score before DocuMind reports not enough evidence.
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={handleCalibrateThreshold}
                      disabled={isCalibrating}
                      isLoading={isCalibrating}
                    >
                      {isCalibrating ? 'Calibrating...' : 'Calibrate'}
                    </Button>
                    <span className="font-mono font-semibold text-xs text-[var(--accent-ink)] px-2.5 py-1 rounded-[6px] bg-[var(--accent-soft)] tabular-nums">
                      {(settings.similarityThreshold ?? 0.45).toFixed(2)}
                    </span>
                  </div>
                </div>

                {calibrationProgress && (
                  <div className="font-mono text-xs text-[var(--accent-ink)]">
                    {calibrationProgress}
                  </div>
                )}

                <input
                  type="range"
                  aria-label="Abstention relevance threshold"
                  min={0.20}
                  max={0.70}
                  step={0.01}
                  value={settings.similarityThreshold ?? 0.45}
                  onChange={(e) => handleThresholdChange(parseFloat(e.target.value))}
                  className="w-full accent-[var(--accent)] cursor-pointer"
                />
                <div className="flex flex-wrap justify-between gap-2 text-xs font-mono text-[var(--text-muted)] tabular-nums">
                  <span>0.20 (permissive)</span>
                  <span>
                    Default: {getModelSimilarityThreshold(settings.embeddingModel).toFixed(2)}
                  </span>
                  <span>0.70 (strict)</span>
                </div>
              </div>

              <div className="pt-4 border-t border-[var(--border)]">
                <div className="flex items-center gap-2 mb-1">
                  <Cpu size={15} className="text-[var(--accent)]" aria-hidden="true" />
                  <span className="text-xs font-semibold text-[var(--text-muted)]">
                    Reasoning Model
                  </span>
                </div>
                <Select
                  label="Answer Synthesis Model"
                  hideLabel
                  helperText="Model used to write grounded answers with inline citations."
                  value={settings.generationModel}
                  onChange={(e) => updateSetting('generationModel', e.target.value)}
                >
                  {MODEL_CONFIG.supportedGenerationModels.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </Select>
              </div>
            </div>

            {/* Storage Integrity Diagnostics */}
            <div className="rounded-[8px] border border-[var(--border)] bg-[var(--surface)] p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[var(--border)]">
                <div className="flex items-center gap-2">
                  <Wrench size={16} className="text-[var(--accent)]" aria-hidden="true" />
                  <h3 className="text-sm font-semibold text-[var(--text)]">
                    Database Integrity &amp; Diagnostics
                  </h3>
                </div>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={handleCheckIntegrity}
                  disabled={isCheckingIntegrity}
                  isLoading={isCheckingIntegrity}
                  leftIcon={!isCheckingIntegrity ? <RefreshCw size={13} /> : undefined}
                >
                  {isCheckingIntegrity ? 'Checking...' : 'Check Integrity'}
                </Button>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge
                      status={integrityReport?.hasIssues ? 'Needs attention' : 'Ready'}
                      size="sm"
                    />
                    <span className="font-mono text-xs text-[var(--text-muted)] tabular-nums">
                      {integrityReport?.totalDocuments || 0} docs ·{' '}
                      {integrityReport?.totalChunks || 0} passages ·{' '}
                      {integrityReport?.totalBlobs || 0} PDFs
                    </span>
                  </div>
                  <p className="text-xs text-[var(--text-muted)]">
                    {integrityReport?.hasIssues
                      ? `Found ${integrityReport.orphanChunksCount} unused passages, ${integrityReport.emptyDocIds.length} empty docs, and ${integrityReport.missingBlobDocIds.length} missing PDFs.`
                      : 'All stored documents, passages, and files match.'}
                  </p>
                </div>

                {integrityReport?.hasIssues && (
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={handleRepairIntegrity}
                    disabled={isRepairingIntegrity}
                    isLoading={isRepairingIntegrity}
                    leftIcon={!isRepairingIntegrity ? <Wrench size={14} /> : undefined}
                  >
                    {isRepairingIntegrity ? 'Repairing...' : 'Repair Storage'}
                  </Button>
                )}
              </div>
            </div>

            {isDeveloperMode && (
              <div className="space-y-3">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setShowSecurityRules(!showSecurityRules)}
                  leftIcon={<KeyRound size={14} />}
                >
                  {showSecurityRules ? 'Hide Security Rules' : 'View Security Rules'}
                </Button>

                {showSecurityRules && (
                  <div className="p-4 rounded-[8px] bg-[var(--surface-subtle)] border border-[var(--border)] space-y-3 text-xs font-mono">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-[var(--text)]">firestore.rules</span>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          const rulesText = `rules_version = '2';\nservice cloud.firestore {\n  match /databases/{database}/documents {\n    match /{document=**} { allow read, write: if false; }\n    function isSignedIn() { return request.auth != null && request.auth.uid != null; }\n    function isOwner(uid) { return isSignedIn() && request.auth.uid == uid; }\n    match /users/{uid}/{document=**} {\n      allow read, write: if isOwner(uid);\n    }\n  }\n}`;
                          navigator.clipboard.writeText(rulesText);
                          setCopiedRules(true);
                          setTimeout(() => setCopiedRules(false), 2000);
                        }}
                        leftIcon={copiedRules ? <Check size={12} /> : <Copy size={12} />}
                      >
                        {copiedRules ? 'Copied' : 'Copy'}
                      </Button>
                    </div>
                    <pre className="text-[11px] text-[var(--text)] whitespace-pre overflow-x-auto max-h-48 p-3 rounded-[6px] bg-[var(--surface)] border border-[var(--border)]">
{`rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /{document=**} { allow read, write: if false; }
    function isSignedIn() { return request.auth != null && request.auth.uid != null; }
    function isOwner(uid) { return isSignedIn() && request.auth.uid == uid; }
    match /users/{uid}/{document=**} {
      allow read, write: if isOwner(uid);
    }
  }
}`}
                    </pre>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Section 5: Destructive Actions (Separated at Bottom) */}
      <section aria-labelledby="settings-reset" className="space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldAlert size={18} className="text-[var(--danger)]" aria-hidden="true" />
            <h2 id="settings-reset" className="text-lg font-semibold text-[var(--danger)]">
              Clear data &amp; reset
            </h2>
          </div>
          <span className="text-xs text-[var(--text-muted)]">5s undo window</span>
        </div>

        <p className="text-xs text-[var(--text-muted)]">
          Each removal asks for confirmation first and offers a 5-second Undo option afterward.
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="p-4 rounded-[8px] bg-[var(--surface)] border border-[var(--border)] flex items-center justify-between gap-3">
            <div className="min-w-0">
              <span className="font-semibold text-xs block text-[var(--text)]">Clear Chats</span>
              <span className="text-xs text-[var(--text-muted)]">Remove saved threads</span>
            </div>
            <Button
              variant="secondary"
              size="sm"
              onClick={() =>
                setActiveClearAction({
                  id: 'chats',
                  title: 'Clear All Chats?',
                  description:
                    'This removes all saved conversation threads from this browser. Your PDFs and notebook notes stay intact.',
                  confirmLabel: 'Clear Chats',
                  action: clearChats,
                  successMessage: 'All chat conversations cleared.',
                })
              }
            >
              Clear
            </Button>
          </div>

          <div className="p-4 rounded-[8px] bg-[var(--surface)] border border-[var(--border)] flex items-center justify-between gap-3">
            <div className="min-w-0">
              <span className="font-semibold text-xs block text-[var(--text)]">
                Clear Quality Runs
              </span>
              <span className="text-xs text-[var(--text-muted)]">Remove past test results</span>
            </div>
            <Button
              variant="secondary"
              size="sm"
              onClick={() =>
                setActiveClearAction({
                  id: 'evals',
                  title: 'Clear Quality Test History?',
                  description:
                    'This removes past quality report runs. Your queued test questions and PDFs stay intact.',
                  confirmLabel: 'Clear Runs',
                  action: clearEvaluationHistory,
                  successMessage: 'Quality run history cleared.',
                })
              }
            >
              Clear
            </Button>
          </div>

          <div className="p-4 rounded-[8px] bg-[var(--surface)] border border-[color-mix(in_srgb,var(--danger)_30%,transparent)] flex items-center justify-between gap-3">
            <div className="min-w-0">
              <span className="font-semibold text-xs block text-[var(--text)]">
                Clear Local Data
              </span>
              <span className="text-xs text-[var(--text-muted)]">Keep appearance settings</span>
            </div>
            <Button
              variant="secondary"
              size="sm"
              className="border-[color-mix(in_srgb,var(--danger)_45%,transparent)] text-[var(--danger)]"
              onClick={() =>
                setActiveClearAction({
                  id: 'allExceptSettings',
                  title: 'Clear All Local Study Data?',
                  description:
                    'This removes all PDFs, passages, chats, and notes from this browser while keeping your theme and settings.',
                  confirmLabel: 'Clear Data',
                  action: clearAllExceptSettings,
                  successMessage: 'All local study data cleared.',
                })
              }
            >
              Clear Data
            </Button>
          </div>

          <div className="p-4 rounded-[8px] bg-[var(--danger-soft)] border border-[color-mix(in_srgb,var(--danger)_35%,transparent)] flex items-center justify-between gap-3">
            <div className="min-w-0">
              <span className="font-semibold text-xs block text-[var(--danger)]">Full Reset</span>
              <span className="text-xs text-[var(--text-muted)]">Reset everything to defaults</span>
            </div>
            <Button
              variant="danger"
              size="sm"
              leftIcon={<Trash2 size={13} />}
              onClick={() =>
                setActiveClearAction({
                  id: 'fullReset',
                  title: 'Perform Full Reset?',
                  description:
                    'This permanently removes all local PDFs, passages, chats, notes, and custom settings.',
                  confirmLabel: 'Reset All',
                  action: fullReset,
                  successMessage: 'Application reset to defaults.',
                })
              }
            >
              Reset All
            </Button>
          </div>
        </div>
      </section>

      {/* Upgrade Guest Account Modal */}
      <Modal
        isOpen={showUpgradeModal}
        onClose={() => setShowUpgradeModal(false)}
        title="Create Account & Sync Data"
        description="Save your existing documents, chats, and notebook notes to your account."
        maxWidth="md"
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setShowUpgradeModal(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              type="submit"
              form="upgrade-guest-form"
              isLoading={isUpgrading}
            >
              {isUpgrading ? 'Migrating...' : 'Create & Migrate'}
            </Button>
          </>
        }
      >
        <form id="upgrade-guest-form" onSubmit={handleUpgradeGuest} className="space-y-3.5">
          <Input
            label="Display Name (Optional)"
            type="text"
            value={upgradeName}
            onChange={(e) => setUpgradeName(e.target.value)}
            placeholder="Jane Doe"
          />
          <Input
            label="Email"
            type="email"
            required
            value={upgradeEmail}
            onChange={(e) => setUpgradeEmail(e.target.value)}
            placeholder="student@university.edu"
          />
          <Input
            label="Password"
            type="password"
            required
            value={upgradePassword}
            onChange={(e) => setUpgradePassword(e.target.value)}
            placeholder="At least 6 characters"
          />
        </form>
      </Modal>

      {/* Import Backup Modal */}
      <Modal
        isOpen={Boolean(pendingBackupSummary)}
        onClose={() => {
          if (!isImporting) setPendingBackupSummary(null);
        }}
        title="Import Backup File"
        description="Choose how to restore this backup into your library."
        maxWidth="md"
        footer={
          <>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setPendingBackupSummary(null)}
              disabled={isImporting}
            >
              Cancel
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => handleExecuteImport('replace')}
              disabled={isImporting}
              className="border-[color-mix(in_srgb,var(--danger)_45%,transparent)] text-[var(--danger)]"
            >
              Replace Existing
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={() => handleExecuteImport('merge')}
              disabled={isImporting}
              isLoading={isImporting}
            >
              Merge Backup
            </Button>
          </>
        }
      >
        {pendingBackupSummary && (
          <div className="space-y-3 text-xs">
            <div className="p-3.5 bg-[var(--surface-subtle)] border border-[var(--border)] rounded-[8px] space-y-1.5">
              <div className="flex justify-between">
                <span className="text-[var(--text-muted)]">Exported on</span>
                <span className="font-semibold">
                  {new Date(pendingBackupSummary.exportedAt).toLocaleDateString()}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--text-muted)]">PDF documents</span>
                <span className="font-mono font-semibold tabular-nums">
                  {pendingBackupSummary.documentCount}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--text-muted)]">Passages</span>
                <span className="font-mono font-semibold tabular-nums">
                  {pendingBackupSummary.chunkCount}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--text-muted)]">PDF files</span>
                <span className="font-mono font-semibold tabular-nums">
                  {pendingBackupSummary.pdfBlobCount}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--text-muted)]">Messages</span>
                <span className="font-mono font-semibold tabular-nums">
                  {pendingBackupSummary.messageCount}
                </span>
              </div>
            </div>
            <p className="text-[var(--text-muted)] leading-relaxed">
              Merge keeps your current library and adds items from the backup. Replace clears local
              data before restoring.
            </p>
          </div>
        )}
      </Modal>

      {/* Destructive Clear Confirmation Modal */}
      <Modal
        isOpen={Boolean(activeClearAction)}
        onClose={() => {
          if (!isExecutingClear) setActiveClearAction(null);
        }}
        title={activeClearAction?.title || 'Confirm Action'}
        maxWidth="sm"
        footer={
          <>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setActiveClearAction(null)}
              disabled={isExecutingClear}
            >
              Cancel
            </Button>
            <Button
              variant="danger"
              size="sm"
              onClick={handleExecuteClearAction}
              disabled={isExecutingClear}
              isLoading={isExecutingClear}
            >
              {isExecutingClear ? 'Working...' : activeClearAction?.confirmLabel || 'Confirm'}
            </Button>
          </>
        }
      >
        {activeClearAction && (
          <div className="space-y-3 text-xs leading-relaxed">
            <p className="text-[var(--text)]">{activeClearAction.description}</p>
            <div className="p-3 bg-[var(--accent-soft)] border border-[color-mix(in_srgb,var(--accent)_30%,transparent)] rounded-[6px] text-[var(--accent-ink)] flex items-start gap-2">
              <Info size={14} className="shrink-0 mt-0.5" aria-hidden="true" />
              <span>An Undo toast will appear for 5 seconds right after clearing.</span>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};
