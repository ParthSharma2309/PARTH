import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  Search,
  LogOut,
  Settings,
  Laptop,
  ChevronDown,
  Sun,
  Moon,
  Cloud,
  CloudOff,
  RefreshCw,
} from 'lucide-react';
import { DocumentRecord } from '../../types/index.ts';
import { useAuth } from '../../auth/AuthProvider.tsx';
import { getSettings, saveSettings } from '../../services/storage.ts';
import { StatusBadge } from './Badge.tsx';

export type NavTab =
  | 'workspace'
  | 'documents'
  | 'dashboard'
  | 'notebook'
  | 'evaluation'
  | 'settings'
  | 'landing';

interface NavbarProps {
  currentTab: NavTab;
  onTabChange: (tab: NavTab) => void;
  documents?: DocumentRecord[];
  onOpenCommandPalette?: () => void;
}

type ThemeMode = 'light' | 'dark' | 'system';

interface UserMenuProps {
  onNavigateSettings: () => void;
}

const UserProfileNavButton: React.FC<UserMenuProps> = ({ onNavigateSettings }) => {
  const { user, isGuest, signOut } = useAuth();
  const [isOpen, setIsOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [currentTheme, setCurrentTheme] = useState<ThemeMode>('system');

  useEffect(() => {
    getSettings()
      .then((s) => {
        if (s?.darkMode) {
          setCurrentTheme(s.darkMode);
        }
      })
      .catch(() => {
        if (document.documentElement.classList.contains('dark')) {
          setCurrentTheme('dark');
        } else if (document.documentElement.classList.contains('light')) {
          setCurrentTheme('light');
        } else {
          setCurrentTheme('system');
        }
      });
  }, []);

  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      setIsSyncing(true);
      setTimeout(() => setIsSyncing(false), 1200);
    };

    const handleOffline = () => {
      setIsOnline(false);
      setIsSyncing(false);
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) {
        setIsOpen(false);
        triggerRef.current?.focus();
      }
    };

    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  const applyTheme = useCallback(async (mode: ThemeMode) => {
    setCurrentTheme(mode);
    const root = document.documentElement;
    if (mode === 'dark') {
      root.classList.add('dark');
      root.classList.remove('light');
      root.setAttribute('data-theme', 'dark');
    } else if (mode === 'light') {
      root.classList.add('light');
      root.classList.remove('dark');
      root.setAttribute('data-theme', 'light');
    } else {
      root.classList.remove('light', 'dark');
      root.removeAttribute('data-theme');
    }

    try {
      const s = await getSettings();
      await saveSettings({ ...s, darkMode: mode });
    } catch (err) {
      console.warn('Could not persist theme preference:', err);
    }
  }, []);

  if (!user) return null;

  const displayName = user.displayName || (user.email ? user.email.split('@')[0] : 'Guest');
  const initial = displayName.charAt(0).toUpperCase();

  return (
    <div className="flex items-center gap-2" ref={menuRef}>
      {isGuest ? (
        <button
          type="button"
          onClick={onNavigateSettings}
          className="hidden md:inline-flex items-center gap-1.5 min-h-[40px] px-3 py-1 rounded-[6px] text-xs font-semibold bg-[var(--warning-soft)] text-[var(--warning)] border border-[color-mix(in_srgb,var(--warning)_35%,transparent)] hover:brightness-95 transition-colors cursor-pointer whitespace-nowrap"
          title="Guest mode: documents stay on this device. Open Settings to sign in and sync."
        >
          <Laptop className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>Guest mode</span>
        </button>
      ) : (
        <div
          className="hidden md:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[999px] text-[11px] font-semibold border whitespace-nowrap"
          style={{
            borderColor: !isOnline
              ? 'color-mix(in srgb, var(--danger) 35%, transparent)'
              : isSyncing
              ? 'color-mix(in srgb, var(--warning) 35%, transparent)'
              : 'color-mix(in srgb, var(--success) 35%, transparent)',
            background: !isOnline
              ? 'var(--danger-soft)'
              : isSyncing
              ? 'var(--warning-soft)'
              : 'var(--success-soft)',
            color: !isOnline
              ? 'var(--danger)'
              : isSyncing
              ? 'var(--warning)'
              : 'var(--success)',
          }}
          title={
            !isOnline
              ? 'Offline: changes stay on this device until you reconnect'
              : isSyncing
              ? 'Syncing changes...'
              : 'Saved to your account'
          }
        >
          {!isOnline ? (
            <>
              <CloudOff className="w-3 h-3 shrink-0" aria-hidden="true" />
              <span>Offline</span>
            </>
          ) : isSyncing ? (
            <>
              <RefreshCw className="w-3 h-3 animate-spin shrink-0" aria-hidden="true" />
              <span>Syncing</span>
            </>
          ) : (
            <>
              <Cloud className="w-3 h-3 shrink-0" aria-hidden="true" />
              <span>Saved</span>
            </>
          )}
        </div>
      )}

      <div className="relative">
        <button
          ref={triggerRef}
          type="button"
          onClick={() => setIsOpen((prev) => !prev)}
          className="flex items-center gap-2 min-h-[44px] md:min-h-[40px] pl-1.5 pr-2.5 py-1 rounded-[6px] border border-[var(--border-strong)] bg-[var(--surface)] hover:bg-[var(--surface-subtle)] text-xs transition-colors cursor-pointer whitespace-nowrap"
          aria-expanded={isOpen}
          aria-haspopup="menu"
          aria-label="Account menu"
        >
          {user.photoURL ? (
            <img
              src={user.photoURL}
              alt={displayName}
              className="w-6 h-6 rounded-full object-cover border border-[var(--border)]"
            />
          ) : (
            <span className="w-6 h-6 rounded-full flex items-center justify-center font-semibold text-[11px] bg-[var(--accent)] text-[var(--on-accent)] shrink-0">
              {isGuest ? <Laptop className="w-3.5 h-3.5" aria-hidden="true" /> : initial}
            </span>
          )}
          <span className="hidden sm:inline font-semibold text-xs text-[var(--text)] max-w-[100px] truncate">
            {displayName}
          </span>
          <ChevronDown
            className={`w-3.5 h-3.5 text-[var(--text-muted)] transition-transform duration-150 ${
              isOpen ? 'rotate-180' : ''
            }`}
            aria-hidden="true"
          />
        </button>

        {isOpen && (
          <div
            style={{ boxShadow: 'var(--shadow-menu)' }}
            className="absolute right-0 top-full mt-2 w-72 max-w-[calc(100vw-24px)] rounded-[10px] bg-[var(--surface)] border border-[var(--border-strong)] p-3 z-50 text-[var(--text)]"
            role="menu"
            aria-orientation="vertical"
          >
            <div className="flex items-center gap-3 p-2.5 rounded-[8px] bg-[var(--surface-subtle)] mb-2.5">
              {user.photoURL ? (
                <img
                  src={user.photoURL}
                  alt={displayName}
                  className="w-10 h-10 rounded-full object-cover border border-[var(--border)] shrink-0"
                />
              ) : (
                <div className="w-10 h-10 rounded-full flex items-center justify-center font-semibold text-sm bg-[var(--accent)] text-[var(--on-accent)] shrink-0">
                  {isGuest ? <Laptop className="w-5 h-5" aria-hidden="true" /> : initial}
                </div>
              )}
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <p className="text-xs font-semibold truncate text-[var(--text)]">{displayName}</p>
                  {isGuest && <StatusBadge status="Uploaded" size="sm" className="!px-2 !py-0 !text-[10px]" />}
                </div>
                <p className="text-[11px] text-[var(--text-muted)] truncate font-mono mt-0.5">
                  {user.email || 'Local guest session'}
                </p>
              </div>
            </div>

            <div className="px-3 py-2 rounded-[8px] border border-[var(--border)] bg-[var(--surface-subtle)] mb-2.5">
              <div className="flex items-center justify-between text-[11px] mb-1">
                <span className="font-semibold text-[var(--text)] flex items-center gap-1.5">
                  {isGuest ? (
                    <Laptop className="w-3.5 h-3.5 text-[var(--warning)]" aria-hidden="true" />
                  ) : !isOnline ? (
                    <CloudOff className="w-3.5 h-3.5 text-[var(--danger)]" aria-hidden="true" />
                  ) : (
                    <Cloud className="w-3.5 h-3.5 text-[var(--success)]" aria-hidden="true" />
                  )}
                  Sync status
                </span>
                <span
                  className="font-semibold text-[11px]"
                  style={{
                    color: isGuest
                      ? 'var(--warning)'
                      : !isOnline
                      ? 'var(--danger)'
                      : isSyncing
                      ? 'var(--warning)'
                      : 'var(--success)',
                  }}
                >
                  {isGuest
                    ? 'On this device'
                    : !isOnline
                    ? 'Offline'
                    : isSyncing
                    ? 'Syncing'
                    : 'Saved'}
                </span>
              </div>
              <p className="text-[11px] text-[var(--text-muted)] leading-relaxed">
                {isGuest
                  ? 'Documents and notes stay on this browser. Sign in to sync across devices.'
                  : !isOnline
                  ? 'Disconnected. Local updates sync automatically once online.'
                  : 'Documents, notes, and conversations are synced.'}
              </p>
            </div>

            <div className="px-1 py-1 mb-2">
              <div className="text-[11px] font-semibold text-[var(--text-muted)] mb-1.5 px-1">
                Appearance
              </div>
              <div className="grid grid-cols-3 gap-1 p-1 rounded-[8px] bg-[var(--surface-subtle)] border border-[var(--border)]">
                <button
                  type="button"
                  onClick={() => applyTheme('light')}
                  className={`flex items-center justify-center gap-1.5 min-h-[36px] py-1.5 rounded-[6px] text-xs font-medium transition-colors cursor-pointer ${
                    currentTheme === 'light'
                      ? 'bg-[var(--surface)] text-[var(--text)] font-semibold border border-[var(--border)]'
                      : 'text-[var(--text-muted)] hover:text-[var(--text)]'
                  }`}
                >
                  <Sun className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Light</span>
                </button>
                <button
                  type="button"
                  onClick={() => applyTheme('dark')}
                  className={`flex items-center justify-center gap-1.5 min-h-[36px] py-1.5 rounded-[6px] text-xs font-medium transition-colors cursor-pointer ${
                    currentTheme === 'dark'
                      ? 'bg-[var(--surface)] text-[var(--text)] font-semibold border border-[var(--border)]'
                      : 'text-[var(--text-muted)] hover:text-[var(--text)]'
                  }`}
                >
                  <Moon className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Dark</span>
                </button>
                <button
                  type="button"
                  onClick={() => applyTheme('system')}
                  className={`flex items-center justify-center gap-1.5 min-h-[36px] py-1.5 rounded-[6px] text-xs font-medium transition-colors cursor-pointer ${
                    currentTheme === 'system'
                      ? 'bg-[var(--surface)] text-[var(--text)] font-semibold border border-[var(--border)]'
                      : 'text-[var(--text-muted)] hover:text-[var(--text)]'
                  }`}
                >
                  <Laptop className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Auto</span>
                </button>
              </div>
            </div>

            <div className="h-px bg-[var(--border)] my-1.5" />

            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setIsOpen(false);
                onNavigateSettings();
              }}
              className="w-full flex items-center gap-2.5 min-h-[40px] px-3 py-2 text-xs font-medium rounded-[6px] hover:bg-[var(--surface-subtle)] text-[var(--text)] transition-colors cursor-pointer text-left"
            >
              <Settings className="w-3.5 h-3.5 text-[var(--text-muted)]" aria-hidden="true" />
              <span>Account & settings</span>
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setIsOpen(false);
                signOut();
              }}
              className="w-full flex items-center gap-2.5 min-h-[40px] px-3 py-2 text-xs font-medium rounded-[6px] hover:bg-[var(--danger-soft)] text-[var(--danger)] transition-colors cursor-pointer text-left mt-0.5"
            >
              <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Sign out</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

export const Navbar: React.FC<NavbarProps> = ({
  currentTab,
  onTabChange,
  onOpenCommandPalette,
}) => {
  const tabs: Array<{ id: NavTab; label: string }> = [
    { id: 'workspace', label: 'Workspace' },
    { id: 'documents', label: 'Documents' },
    { id: 'dashboard', label: 'Dashboard' },
    { id: 'notebook', label: 'Notebook' },
    { id: 'evaluation', label: 'Evaluation' },
    { id: 'settings', label: 'Settings' },
  ];

  return (
    <header className="nav" aria-label="Main navigation">
      <button
        type="button"
        onClick={() => onTabChange('landing')}
        className="shrink-0 pr-3 min-h-[44px] md:min-h-[40px] flex items-center bg-transparent border-0 cursor-pointer text-left font-semibold tracking-[-0.015em] text-[20px] leading-tight text-[var(--text)] whitespace-nowrap"
        style={{ fontFamily: 'var(--font-display)' }}
        aria-label="DocuMind welcome page"
      >
        DocuMind
      </button>

      <nav className="nav-tabs" aria-label="Sections">
        {tabs.map((tab) => {
          const isActive = currentTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onTabChange(tab.id)}
              className={`nav-tab ${isActive ? 'active' : ''}`}
              aria-current={isActive ? 'page' : undefined}
            >
              {tab.label}
            </button>
          );
        })}
      </nav>

      <div className="flex items-center gap-2 ml-auto shrink-0">
        {onOpenCommandPalette && (
          <button
            type="button"
            onClick={onOpenCommandPalette}
            className="inline-flex items-center gap-2 min-h-[44px] md:min-h-[40px] px-2.5 sm:px-3 py-1.5 rounded-[6px] border border-[var(--border-strong)] bg-[var(--surface)] hover:bg-[var(--surface-subtle)] text-[var(--text-muted)] hover:text-[var(--text)] text-xs font-medium whitespace-nowrap cursor-pointer transition-colors"
            aria-label="Search documents and actions (Command+K)"
            title="Search & actions (Cmd+K)"
          >
            <Search size={15} strokeWidth={1.6} aria-hidden="true" />
            <span className="hidden lg:inline">Search & actions</span>
            <kbd className="hidden sm:inline-block px-1.5 py-0.5 mono text-[10px] rounded-[4px] border border-[var(--border)] bg-[var(--surface-subtle)]">
              ⌘K
            </kbd>
          </button>
        )}

        <UserProfileNavButton onNavigateSettings={() => onTabChange('settings')} />
      </div>
    </header>
  );
};
