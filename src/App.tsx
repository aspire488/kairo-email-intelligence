/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { User } from 'firebase/auth';
import { initAuth, isAuthConfigured, googleSignIn, logout, describeAuthError, renewAccessToken } from './lib/auth.ts';
import {
  KAIRO_STANDARD_LABELS,
  listGmailMessages,
  getGmailMessage,
  getGmailThread,
  getGmailMessageLabels,
  getGmailProfile,
  GmailProfile,
  ensureKairoLabels,
  archiveGmailMessage,
  modifyGmailMessageLabels,
  batchModifyGmailMessages,
  createGmailDraft,
  sendGmailMessage,
} from './lib/gmail.ts';
import {
  deterministicClassify,
  aggregateOSSContributions,
} from './lib/deterministic.ts';
import {
  loadUserPreferences,
  saveUserPreferences,
  loadAuditLog,
  recordAuditLog,
  loadClassificationCache,
  saveClassificationCache,
  isOnboardingCompleted,
  setOnboardingCompleted,
  loadTheme,
  saveTheme,
  setStorageUser,
  clearUserData,
  clearAuditLog,
  purgeLegacyGlobalKeys,
} from './lib/storage.ts';
import { validateGmailQuery } from './lib/gmailQuery.ts';
import { apiJson, ApiError } from './lib/api.ts';
import {
  EmailMessage,
  EmailCategory,
  PriorityLevel,
  UserPreferences,
  AuditLogEntry,
  ExecutiveBriefing,
  OSSContributionItem,
  ThemeMode,
  ChatSuggestedAction,
} from './types/index.ts';

// Views
import { OverviewView } from './views/OverviewView.tsx';
import { PriorityInboxView } from './views/PriorityInboxView.tsx';
import { ChatWithKairoView } from './views/ChatWithKairoView.tsx';
import { OSSIntelligenceView } from './views/OSSIntelligenceView.tsx';
import { PersonalAcademicView } from './views/PersonalAcademicView.tsx';
import { CareerView } from './views/CareerView.tsx';
import { AllMailView } from './views/AllMailView.tsx';
import { NewslettersView } from './views/NewslettersView.tsx';
import { AuditLogView } from './views/AuditLogView.tsx';
import { SmartSearchView } from './views/SmartSearchView.tsx';
import { SettingsView } from './views/SettingsView.tsx';
import { MobileMoreHubView } from './views/MobileMoreHubView.tsx';

// Modals & Cross-Platform Components
import { ConfirmationModal } from './components/ConfirmationModal.tsx';
import { WelcomeScreen } from './components/WelcomeScreen.tsx';
import { ThreadDetailModal } from './components/ThreadDetailModal.tsx';
import { ReplyComposerModal, type ReplyHeaders } from './components/ReplyComposerModal.tsx';
import { ClassificationCorrectionModal } from './components/ClassificationCorrectionModal.tsx';
import { FirstRunModal } from './components/FirstRunModal.tsx';
import { UsabilityTestingModule } from './components/UsabilityTestingModule.tsx';
import { MobileBottomNav } from './components/MobileBottomNav.tsx';
import { OfflineSyncBanner } from './components/OfflineSyncBanner.tsx';
import { DeviceManagementModal } from './components/DeviceManagementModal.tsx';

// Cross-Platform Utilities
import { useGlobalShortcuts } from './lib/shortcuts.ts';
import { currentPlatform } from './lib/platform.ts';
import {
  loadSyncState,
  saveSyncState,
  cacheEmailsForOffline,
  loadOfflineCachedEmails,
  ClientSyncState,
} from './lib/syncService.ts';
import { initializeNotificationChannels, dispatchNotification } from './lib/notifications.ts';

// Icons
import { ArrowsClockwise, CheckCircle, DeviceMobile, List, Moon, Sun, WarningCircle, X } from '@phosphor-icons/react';
import { Sidebar, buildNavModel } from './components/Sidebar.tsx';
import { buildMailboxProfile } from './lib/mailboxProfile.ts';
import { StatusChip, ConnectionState } from './components/StatusChip.tsx';
import { CommandMenu, Command } from './components/CommandMenu.tsx';

type Notice = { tone: 'ok' | 'warn' | 'error'; text: string };

// Pre-namespacing global keys cannot be attributed to an account: remove them once.
purgeLegacyGlobalKeys();

const isNetworkError = (err: unknown) =>
  (typeof navigator !== 'undefined' && !navigator.onLine) || err instanceof TypeError;
const errText = (err: unknown) => (err instanceof Error ? err.message : String(err));

export default function App() {
  // Theme state (The Archive defaults to light theme PRIMARY)
  const [theme, setTheme] = useState<ThemeMode>(() => {
    // No saved choice yet: follow the system preference.
    try {
      if (localStorage.getItem('kairo_theme_mode_v1') === null && window.matchMedia('(prefers-color-scheme: dark)').matches) {
        return 'dark';
      }
    } catch {
      /* storage unavailable: fall through to the stored/default theme */
    }
    return loadTheme();
  });
  const [showCommandMenu, setShowCommandMenu] = useState<boolean>(false);

  // Synchronize HTML theme class
  useEffect(() => {
    if (theme === 'dark') {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
    saveTheme(theme);
  }, [theme]);

  // Auth & Connection State
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [gmailProfile, setGmailProfile] = useState<GmailProfile | null>(null);
  const [connectionState, setConnectionState] = useState<ConnectionState>('DISCONNECTED');
  const [authError, setAuthError] = useState<string | null>(null);
  const [isSigningIn, setIsSigningIn] = useState<boolean>(false);

  // Active view tab
  const [activeTab, setActiveTab] = useState<string>('overview');
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState<boolean>(false);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState<boolean>(false);
  const [isMobileViewport, setIsMobileViewport] = useState<boolean>(
    () => typeof window !== 'undefined' && window.matchMedia('(max-width: 767px)').matches
  );

  // Track the mobile breakpoint so the off-canvas drawer can be removed from the
  // accessibility tree and tab order while it is closed.
  useEffect(() => {
    const query = window.matchMedia('(max-width: 767px)');
    const handleChange = () => setIsMobileViewport(query.matches);
    handleChange();
    query.addEventListener('change', handleChange);
    return () => query.removeEventListener('change', handleChange);
  }, []);

  // Email data state
  const [emails, setEmails] = useState<EmailMessage[]>([]);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [preferences, setPreferences] = useState<UserPreferences>(loadUserPreferences);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>(loadAuditLog);
  const [briefing, setBriefing] = useState<ExecutiveBriefing | null>(null);
  const [isGeneratingBriefing, setIsGeneratingBriefing] = useState<boolean>(false);
  const [isProvisioningLabels, setIsProvisioningLabels] = useState<boolean>(false);

  // Modals state
  const [selectedEmail, setSelectedEmail] = useState<EmailMessage | null>(null);
  const [replyingEmail, setReplyingEmail] = useState<EmailMessage | null>(null);
  const [correctingEmail, setCorrectingEmail] = useState<EmailMessage | null>(null);
  const [showFirstRunModal, setShowFirstRunModal] = useState<boolean>(false);
  const [showUsabilityTestingModal, setShowUsabilityTestingModal] = useState<boolean>(false);
  const [showDevicesModal, setShowDevicesModal] = useState<boolean>(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  // Set while the visible mail is the offline copy rather than live Gmail data.
  const [offlineSavedAt, setOfflineSavedAt] = useState<number | null>(null);
  const [authEpoch, setAuthEpoch] = useState<number>(0);
  const activeUidRef = useRef<string | null>(null);

  const notify = useCallback((text: string, tone: Notice['tone'] = 'ok') => setNotice({ tone, text }), []);
  useEffect(() => {
    if (!notice || notice.tone === 'error') return;
    const t = setTimeout(() => setNotice(null), 7000);
    return () => clearTimeout(t);
  }, [notice]);

  // Cross-device synchronization state
  const [syncState, setSyncState] = useState<ClientSyncState>(loadSyncState);

  // Online/Offline tracking and notification channels
  useEffect(() => {
    initializeNotificationChannels();

    const handleOnline = () => {
      setSyncState((prev) => ({ ...prev, isOnline: true }));
      // Leave the offline copy as soon as the connection returns.
      setAuthEpoch((n) => n + 1);
    };
    const handleOffline = () => setSyncState((prev) => ({ ...prev, isOnline: false }));

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  // Cache emails locally whenever updated
  useEffect(() => {
    // Never re-cache the offline copy itself: that would refresh its timestamp.
    if (emails.length > 0 && connectionState === 'LIVE_CONNECTED' && offlineSavedAt === null) {
      cacheEmailsForOffline(emails);
      setSyncState((prev) => {
        const next = { ...prev, lastSyncedTimestamp: Date.now() };
        saveSyncState(next);
        return next;
      });
    }
  }, [emails, connectionState, offlineSavedAt]);

  // Global keyboard shortcuts for desktop productivity
  useGlobalShortcuts({
    onSearch: () => setActiveTab('search'),
    onCommandMenu: () => setShowCommandMenu((v) => !v),
    onOpenChat: () => setActiveTab('chat'),
    onOverview: () => setActiveTab('overview'),
    onPriorityInbox: () => setActiveTab('priority'),
    onSync: () => syncNow(),
    onCloseModal: () => {
      setSelectedEmail(null);
      setReplyingEmail(null);
      setCorrectingEmail(null);
      setShowFirstRunModal(false);
      setShowUsabilityTestingModal(false);
      setShowDevicesModal(false);
    },
  });

  // Confirmation dialog
  const [confirmDialog, setConfirmDialog] = useState<{
    isOpen: boolean;
    title: string;
    description: string;
    actionLabel?: string;
    isDestructive?: boolean;
    details?: string[];
    onConfirm: () => void;
    onCancel?: () => void;
  }>({
    isOpen: false,
    title: '',
    description: '',
    onConfirm: () => {},
  });

  const mailboxProfile = useMemo(() => buildMailboxProfile(emails), [emails]);

  // Aggregated OSS Items
  const ossItems: OSSContributionItem[] = useMemo(() => {
    return aggregateOSSContributions(emails);
  }, [emails]);

  const resetWorkspaceState = useCallback(() => {
    setEmails([]);
    setBriefing(null);
    setSelectedEmail(null);
    setReplyingEmail(null);
    setCorrectingEmail(null);
    setOfflineSavedAt(null);
  }, []);

  // Binds per-account storage to the signed-in uid. A different uid than the
  // previous one means an account switch: wipe the previous account's state.
  const activateUser = useCallback(
    (u: User) => {
      const prev = activeUidRef.current;
      if (prev !== u.uid) {
        if (prev) {
          clearUserData(prev);
          resetWorkspaceState();
        }
        activeUidRef.current = u.uid;
        setStorageUser(u.uid);
        setPreferences(loadUserPreferences());
        setAuditLogs(loadAuditLog());
        setSyncState(loadSyncState());
      }
      setUser(u);
    },
    [resetWorkspaceState]
  );

  const deactivateUser = useCallback(() => {
    clearUserData(activeUidRef.current);
    activeUidRef.current = null;
    setStorageUser(null);
    resetWorkspaceState();
    setUser(null);
    setToken(null);
    setGmailProfile(null);
    setPreferences(loadUserPreferences());
    setAuditLogs(loadAuditLog());
    setSyncState(loadSyncState());
    setConnectionState('DISCONNECTED');
  }, [resetWorkspaceState]);

  // Offline (or Gmail unreachable): show this account's cached copy, read-only.
  const enterOfflineView = useCallback(
    (u: User) => {
      activateUser(u);
      const cached = loadOfflineCachedEmails();
      setToken(null);
      setGmailProfile(null);
      if (cached) {
        setEmails(cached.emails);
        setOfflineSavedAt(cached.savedAt);
        setAuthError(null);
        setConnectionState('OFFLINE_CACHED');
      } else {
        setConnectionState('DISCONNECTED');
        setAuthError('You are offline and there is no cached copy of your mail yet. Reconnect to load it.');
      }
    },
    [activateUser]
  );

  // Auth initialization (re-run via authEpoch to leave the offline view)
  useEffect(() => {
    const unsubscribe = initAuth(
      (authenticatedUser, accessToken) => {
        activateUser(authenticatedUser);
        setToken(accessToken);
        verifyAndLoadGmail(accessToken, authenticatedUser);
      },
      (failedUser, reason) => {
        if (!failedUser) {
          deactivateUser();
        } else if (reason === 'network') {
          enterOfflineView(failedUser);
        } else {
          // Firebase user exists but no Gmail grant in this session: re-authorize.
          setToken(null);
          setGmailProfile(null);
          setEmails([]);
          setConnectionState('DISCONNECTED');
        }
      }
    );
    return () => unsubscribe();
  }, [authEpoch]);

  // Returning to the app after a while: swap in a renewed Gmail token before it is needed.
  const lastRenewRef = useRef(Date.now());
  useEffect(() => {
    const onVisible = async () => {
      if (document.visibilityState !== 'visible' || !token || Date.now() - lastRenewRef.current < 10 * 60 * 1000) return;
      lastRenewRef.current = Date.now();
      const fresh = await renewAccessToken();
      if (fresh && fresh !== token) setToken(fresh);
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [token]);

  // Verify real live connection with Gmail API
  const verifyAndLoadGmail = async (accessToken: string, authUser: User) => {
    setConnectionState('CONNECTING');
    try {
      // Test real connection and retrieve account statistics
      const profile = await getGmailProfile(accessToken);
      setGmailProfile(profile);
      setConnectionState('LIVE_CONNECTED');
      setAuthError(null);
      loadRealGmailData(accessToken);
    } catch (err: any) {
      console.warn('Real Gmail API check failed:', err);
      if (isNetworkError(err)) {
        enterOfflineView(authUser);
        return;
      }
      setConnectionState('AUTH_ERROR');
      const detail = String(err?.message || '');
      // Report the real cause: a disabled API is a project setup problem, not an expired token.
      setAuthError(
        /SERVICE_DISABLED|accessNotConfigured|has not been used in project/i.test(detail)
          ? 'Gmail API is not enabled in this app\'s Google Cloud project. Enable the Gmail API there, then sync again.'
          : /\(403\)/.test(detail)
          ? 'Gmail refused access (403). Sign in again and grant Gmail permission.'
          : 'Gmail access token expired or requires re-authorization.'
      );
    }
  };

  const syncNow = () => {
    if (token) loadRealGmailData(token);
    else if (user) setAuthEpoch((n) => n + 1);
  };

  // Consequential actions (archive, label, send, flags) are refused, not queued, without a live connection.
  const isActionBlocked = (): boolean => {
    if (!syncState.isOnline || offlineSavedAt !== null || !token) {
      notify('You are offline: this action was not performed. Reconnect and try again.', 'warn');
      return true;
    }
    return false;
  };

  const loadRealGmailData = useCallback(
    async (accessToken: string, retried = false): Promise<void> => {
      setIsSyncing(true);
      try {
        // Newest mail, plus recent non-GitHub mail: a burst of notifications must not starve School, Career and the rest.
        const [recent, beyond] = await Promise.all([
          listGmailMessages(accessToken, { maxResults: 35 }),
          listGmailMessages(accessToken, { q: '-from:notifications@github.com', maxResults: 75 }).catch(() => ({ messages: [] })),
        ]);
        const seen = new Set<string>();
        const messages = [...recent.messages, ...beyond.messages].filter((m) => !seen.has(m.id) && seen.add(m.id));
        if (messages.length === 0) {
          setEmails([]);
          setIsSyncing(false);
          return;
        }

        // Mail already held only needs its current labels; only new mail is downloaded in full.
        const known = new Map((loadOfflineCachedEmails()?.emails ?? []).map((e) => [e.id, e]));
        const fetchedEmails: EmailMessage[] = [];
        for (let i = 0; i < messages.length; i += 10) {
          const results = await Promise.allSettled(
            messages.slice(i, i + 10).map(async (m) => {
              const held = known.get(m.id);
              if (!held?.headers) return getGmailMessage(accessToken, m.id); // entries cached by older builds lack headers
              const labelIds = await getGmailMessageLabels(accessToken, m.id);
              return { ...held, labelIds, isUnread: labelIds.includes('UNREAD'), isStarred: labelIds.includes('STARRED') };
            })
          );
          results.forEach((r) => {
            if (r.status === 'fulfilled') fetchedEmails.push(r.value);
          });
        }

        const cache = loadClassificationCache();
        const unclassifiedForAI: EmailMessage[] = [];

        const classifiedEmails = fetchedEmails.map((email) => {
          // Keep only AI results and the user's own per-message corrections; rule results are recomputed
          // (older builds cached sender-wide rule results as user_override, which this also heals).
          const cached = cache[email.id];
          if (cached && (cached.source === 'gemini' || (cached.source === 'user_override' && cached.reason?.startsWith('User corrected')))) {
            return { ...email, classification: cache[email.id] };
          }

          const det = deterministicClassify(email, preferences);
          if (det && det.category) {
            const fullClassification = {
              category: det.category,
              priority: (det.priority ?? 1) as PriorityLevel,
              action_required: Boolean(det.action_required),
              action: det.action || null,
              repository: det.repository || null,
              pr_number: det.pr_number || null,
              confidence: det.confidence ?? 0.9,
              reason: det.reason || 'Deterministic match',
              suggested_label: det.suggested_label || 'KAIRO/IMPORTANT',
              analyzedAt: new Date().toISOString(),
              source: det.source || 'deterministic',
              ossStatus: det.ossStatus,
            };
            cache[email.id] = fullClassification;
            return { ...email, classification: fullClassification };
          }

          unclassifiedForAI.push(email);
          return email;
        });

        // Mail you sent yourself (Gmail's SENT label) never needs a reply from you.
        const settleOwnMail = (list: EmailMessage[]) =>
          list.map((e) =>
            e.labelIds?.includes('SENT') && e.classification?.action_required
              ? { ...e, classification: { ...e.classification, action_required: false, action: null } }
              : e
          );

        // Show mail now; Gemini results replace rows as they arrive.
        setEmails(settleOwnMail(classifiedEmails));
        setOfflineSavedAt(null);

        // Up to 40 per sync (the server's per-request cap) in batches of 20, so each Gemini call stays short.
        for (let start = 0; start < Math.min(unclassifiedForAI.length, 40); start += 20) {
          try {
            const aiPayload = unclassifiedForAI.slice(start, start + 20).map((e) => ({
              id: e.id,
              from: e.from,
              subject: e.subject,
              snippet: e.snippet,
              date: e.date,
              bodyPreview: e.bodyText.slice(0, 600),
            }));

            const { results } = await apiJson<{ results: unknown[] }>('/api/ai/classify', {
              method: 'POST',
              body: JSON.stringify({ emails: aiPayload }),
            });

            if (Array.isArray(results)) {
                results.forEach((resItem: any) => {
                  const idx = classifiedEmails.findIndex((e) => e.id === resItem.id);
                  const target = classifiedEmails[idx];
                  // A result without a category stays unclassified rather than guessed.
                  if (target && resItem.category) {
                    const fullClass = {
                      category: resItem.category,
                      priority: (resItem.priority ?? 3) as PriorityLevel,
                      action_required: Boolean(resItem.action_required),
                      action: resItem.action || null,
                      repository: resItem.repository || null,
                      pr_number: resItem.pr_number || null,
                      confidence: resItem.confidence ?? 0.92,
                      reason: resItem.reason || 'Gemini contextual reasoning',
                      suggested_label: resItem.suggested_label || 'KAIRO/IMPORTANT',
                      key_takeaway: resItem.key_takeaway,
                      analyzedAt: new Date().toISOString(),
                      source: 'gemini' as const,
                    };
                    classifiedEmails[idx] = { ...target, classification: fullClass };
                    cache[target.id] = fullClass;
                  }
                });
              }
          } catch (err) {
            console.warn('AI classification pass skipped or partially failed:', err);
            break;
          }
        }

        saveClassificationCache(cache);
        const finalEmails = settleOwnMail(classifiedEmails);
        setEmails(finalEmails);

        if (!isOnboardingCompleted()) {
          setShowFirstRunModal(true);
        }

        generateBriefingForEmails(finalEmails, user?.email || undefined);
      } catch (err: any) {
        // Google tokens last an hour: get a renewed one from the server and retry once.
        if (!retried && /\(401\)/.test(String(err?.message))) {
          const fresh = await renewAccessToken();
          if (fresh) {
            setToken(fresh);
            return loadRealGmailData(fresh, true);
          }
        }
        console.error('Failed to sync Gmail:', err);
        if (isNetworkError(err) && user) {
          enterOfflineView(user);
        } else {
          setConnectionState('AUTH_ERROR');
        }
      } finally {
        setIsSyncing(false);
      }
    },
    [preferences, user, enterOfflineView]
  );

  const generateBriefingForEmails = async (
    targetEmails: EmailMessage[],
    userEmailAddr?: string
  ) => {
    setIsGeneratingBriefing(true);
    try {
      const payload = targetEmails.filter((e) => e.classification).slice(0, 40).map((e) => ({
        id: e.id,
        subject: e.subject,
        from: e.from,
        category: e.classification?.category,
        priority: e.classification?.priority,
        action_required: Boolean(e.classification?.action_required),
        action: e.classification?.action,
        repository: e.classification?.repository,
        pr_number: e.classification?.pr_number,
        date: e.date,
      }));

      const { briefing: generated } = await apiJson<Record<string, unknown>>('/api/ai/briefing', {
        method: 'POST',
        body: JSON.stringify({ userEmail: userEmailAddr, processedEmails: payload }),
      });

      setBriefing({
        ...(generated as any),
        generatedAt: new Date().toISOString(),
      });
    } catch (err) {
      console.warn('Briefing generation error:', err);
      notify(err instanceof ApiError && err.code === 'ai_not_configured' ? 'Briefings need AI. Add your free Gemini key in Settings → AI.' : `Couldn't write the briefing: ${err instanceof Error ? err.message : 'unknown error'}`, 'error');
    } finally {
      setIsGeneratingBriefing(false);
    }
  };

  const handleSignIn = async () => {
    setIsSigningIn(true);
    setAuthError(null);
    try {
      const result = await googleSignIn();
      if (result) {
        activateUser(result.user);
        setToken(result.accessToken);
        verifyAndLoadGmail(result.accessToken, result.user);
      }
    } catch (err: any) {
      // Code only: never log tokens or the account identifier.
      console.warn('Google Sign In failed:', err?.code || 'unknown');
      setAuthError(describeAuthError(err));
      setConnectionState('AUTH_ERROR');
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    try {
      await logout();
    } finally {
      // Local data is wiped even if the server-side logout call failed.
      deactivateUser();
    }
  };

  const recordLog = (entry: Parameters<typeof recordAuditLog>[0]) => {
    const log = recordAuditLog(entry);
    setAuditLogs((prev) => [log, ...prev]);
  };

  const handleProvisionLabels = async () => {
    if (!token) {
      notify('Connect Gmail first: labels can only be created in a signed-in account.', 'warn');
      return;
    }
    if (isActionBlocked()) return;

    setIsProvisioningLabels(true);
    try {
      const { failures } = await ensureKairoLabels(token);
      const total = KAIRO_STANDARD_LABELS.length;
      if (failures.length === 0) {
        recordLog({
          actionType: 'LABEL_CREATED',
          description: `Verified all ${total} KAIRO labels exist in Gmail`,
          status: 'executed',
        });
        notify(`All ${total} KAIRO labels are present in Gmail.`);
      } else {
        const failedNames = failures.map((f) => f.name);
        recordLog({
          actionType: 'LABEL_CREATED',
          description: `PARTIAL: ${total - failures.length} of ${total} KAIRO labels present; ${failures.length} could not be created`,
          status: 'executed',
          details: { failed: failedNames },
        });
        notify(
          `Only ${total - failures.length} of ${total} labels are present. Could not create: ${failedNames.slice(0, 3).join(', ')}${failedNames.length > 3 ? '...' : ''}. ${failures[0].error}`,
          'error'
        );
      }
    } catch (err) {
      notify(`Label provisioning failed: ${errText(err)}`, 'error');
    } finally {
      setIsProvisioningLabels(false);
    }
  };

  // Files every synced message under the KAIRO label its sorting suggests. Adds labels only: inbox, read state and other labels stay.
  const handleSortIntoLabels = () => {
    const plan = new Map<string, EmailMessage[]>();
    for (const e of emails) {
      const name = e.classification?.suggested_label;
      if (name && (KAIRO_STANDARD_LABELS as readonly string[]).includes(name)) plan.set(name, [...(plan.get(name) ?? []), e]);
    }
    if (plan.size === 0) {
      notify('Nothing to sort yet: sync your mail first.', 'warn');
      return;
    }
    const total = [...plan.values()].reduce((n, list) => n + list.length, 0);
    setConfirmDialog({
      isOpen: true,
      title: 'Sort mail into KAIRO labels',
      description: `Add a KAIRO label to ${total} synced message${total === 1 ? '' : 's'}. Nothing is archived, moved or deleted; you can remove a label in Gmail at any time.`,
      details: [...plan].map(([name, list]) => `${name}: ${list.length}`),
      isDestructive: false,
      actionLabel: preferences.dryRunMode ? 'Dry run (no changes)' : 'Add labels in Gmail',
      onConfirm: async () => {
        setConfirmDialog((prev) => ({ ...prev, isOpen: false }));
        if (preferences.dryRunMode) {
          recordLog({ actionType: 'LABEL_APPLIED', description: `[DRY-RUN] Would label ${total} messages into ${plan.size} KAIRO labels (Gmail unchanged)`, status: 'preview' });
          notify(`Dry run: ${total} messages were not labelled. Turn off dry run in Settings to label them in Gmail.`, 'warn');
          return;
        }
        if (isActionBlocked() || !token) return;
        setIsProvisioningLabels(true);
        try {
          const { labels } = await ensureKairoLabels(token);
          let applied = 0;
          const failed: string[] = [];
          const added = new Map<string, string>(); // message id -> label id
          for (const [name, list] of plan) {
            const labelId = labels[name];
            const ids = list.filter((e) => labelId && !e.labelIds?.includes(labelId)).map((e) => e.id);
            if (!labelId) {
              failed.push(name);
              continue;
            }
            if (ids.length === 0) continue;
            try {
              await batchModifyGmailMessages(token, ids, [labelId]);
              applied += ids.length;
              ids.forEach((id) => added.set(id, labelId));
            } catch {
              failed.push(name);
            }
          }
          setEmails((prev) => prev.map((e) => (added.has(e.id) ? { ...e, labelIds: [...(e.labelIds ?? []), added.get(e.id)!] } : e)));
          recordLog({
            actionType: 'LABEL_APPLIED',
            description: `Labelled ${applied} messages into KAIRO labels in Gmail${failed.length ? `; failed: ${failed.join(', ')}` : ''}`,
            status: 'executed',
          });
          notify(
            failed.length
              ? `Labelled ${applied} messages. Could not label: ${failed.join(', ')}.`
              : applied
              ? `Labelled ${applied} messages in Gmail.`
              : 'Every synced message already has its KAIRO label.',
            failed.length ? 'error' : undefined
          );
        } catch (err) {
          notify(`Sorting into labels failed: ${errText(err)}`, 'error');
        } finally {
          setIsProvisioningLabels(false);
        }
      },
    });
  };

  const archiveDryRunNotice = (count: number) =>
    notify(`Dry run: not archived. ${count} message${count === 1 ? '' : 's'} left untouched in Gmail. Turn off dry-run in Settings to archive for real.`, 'warn');

  const handleArchiveEmail = (email: EmailMessage) => {
    setConfirmDialog({
      isOpen: true,
      title: 'Archive Conversation',
      description: `Archive "${email.subject}"? This removes the message from INBOX and organizes it under its classified label.`,
      details: [`From: ${email.fromName}`, `Subject: ${email.subject}`],
      isDestructive: false,
      actionLabel: preferences.dryRunMode ? 'Dry run (no changes)' : 'Archive in Gmail',
      onConfirm: async () => {
        setConfirmDialog((prev) => ({ ...prev, isOpen: false }));

        if (preferences.dryRunMode) {
          recordLog({
            actionType: 'MESSAGE_ARCHIVED',
            description: `[DRY-RUN] Not archived: "${email.subject}" (Gmail unchanged)`,
            messageId: email.id,
            status: 'preview',
          });
          archiveDryRunNotice(1);
          return;
        }
        if (isActionBlocked() || !token) return;

        try {
          await archiveGmailMessage(token, email.id);
          recordLog({
            actionType: 'MESSAGE_ARCHIVED',
            description: `Archived email "${email.subject}" from inbox`,
            messageId: email.id,
            status: 'executed',
          });
          setEmails((prev) => prev.filter((e) => e.id !== email.id));
          if (selectedEmail?.id === email.id) setSelectedEmail(null);
          notify('Archived in Gmail.');
        } catch (err) {
          notify(`Could not archive: ${errText(err)}`, 'error');
        }
      },
    });
  };

  const handleBatchArchive = (emailIds: string[]) => {
    const targetEmails = emails.filter((e) => emailIds.includes(e.id));
    if (targetEmails.length === 0) return;

    setConfirmDialog({
      isOpen: true,
      title: 'Batch Archive Clutter',
      description: `Archive ${targetEmails.length} selected email(s)? These messages will be safely removed from INBOX.`,
      details: targetEmails.slice(0, 4).map((e) => `${e.fromName}: ${e.subject}`),
      isDestructive: false,
      actionLabel: preferences.dryRunMode ? 'Dry run (no changes)' : `Archive ${targetEmails.length} Messages`,
      onConfirm: async () => {
        setConfirmDialog((prev) => ({ ...prev, isOpen: false }));

        if (preferences.dryRunMode) {
          recordLog({
            actionType: 'MESSAGE_ARCHIVED',
            description: `[DRY-RUN] Not archived: ${targetEmails.length} emails (Gmail unchanged)`,
            status: 'preview',
            details: { count: targetEmails.length },
          });
          archiveDryRunNotice(targetEmails.length);
          return;
        }
        if (isActionBlocked() || !token) return;

        const archivedIds: string[] = [];
        let firstError: unknown = null;
        for (const email of targetEmails) {
          try {
            await archiveGmailMessage(token, email.id);
            archivedIds.push(email.id);
          } catch (err) {
            firstError = err;
            break;
          }
        }
        if (archivedIds.length > 0) {
          recordLog({
            actionType: 'MESSAGE_ARCHIVED',
            description: `Batch archived ${archivedIds.length} of ${targetEmails.length} messages from inbox`,
            status: 'executed',
            details: { count: archivedIds.length },
          });
          setEmails((prev) => prev.filter((e) => !archivedIds.includes(e.id)));
        }
        if (firstError) {
          notify(`Archived ${archivedIds.length} of ${targetEmails.length}; stopped on error: ${errText(firstError)}`, 'error');
        } else {
          notify(`Archived ${archivedIds.length} messages in Gmail.`);
        }
      },
    });
  };

  const handleApplyLabel = async (email: EmailMessage, labelName: string) => {
    if (preferences.dryRunMode) {
      recordLog({
        actionType: 'LABEL_APPLIED',
        description: `[DRY-RUN] Would apply label "${labelName}" to "${email.subject}" (Gmail unchanged)`,
        messageId: email.id,
        status: 'preview',
      });
      notify(`Dry run: label "${labelName}" was not applied.`, 'warn');
      return;
    }
    if (isActionBlocked() || !token) return;

    try {
      const { labels, failures } = await ensureKairoLabels(token);
      const labelId = labels[labelName];
      if (!labelId) {
        const reason = failures.find((f) => f.name === labelName)?.error ?? 'label does not exist';
        notify(`Label "${labelName}" was not applied: ${reason}`, 'error');
        return;
      }
      await modifyGmailMessageLabels(token, email.id, [labelId], []);
      recordLog({
        actionType: 'LABEL_APPLIED',
        description: `Applied label "${labelName}" in Gmail to "${email.subject}"`,
        messageId: email.id,
        status: 'executed',
      });
      notify(`Applied "${labelName}" in Gmail.`);
    } catch (err) {
      notify(`Failed to apply label: ${errText(err)}`, 'error');
    }
  };

  // Mark read/unread and star/unstar: real Gmail label changes, reflected only after Gmail confirms.
  const handleSetFlag = async (email: EmailMessage, flag: 'UNREAD' | 'STARRED', on: boolean) => {
    if (isActionBlocked() || !token) return;
    try {
      await modifyGmailMessageLabels(token, email.id, on ? [flag] : [], on ? [] : [flag]);
      const patch = (e: EmailMessage): EmailMessage => ({
        ...e,
        labelIds: on ? Array.from(new Set([...e.labelIds, flag])) : e.labelIds.filter((l) => l !== flag),
        ...(flag === 'UNREAD' ? { isUnread: on } : { isStarred: on }),
      });
      setEmails((prev) => prev.map((e) => (e.id === email.id ? patch(e) : e)));
      setSelectedEmail((prev) => (prev && prev.id === email.id ? patch(prev) : prev));
    } catch (err) {
      notify(`Could not update ${flag === 'UNREAD' ? 'read state' : 'star'}: ${errText(err)}`, 'error');
    }
  };

  const loadThread = (threadId: string) => {
    if (!token || !syncState.isOnline || offlineSavedAt !== null) {
      return Promise.reject(new Error('Full thread is unavailable offline.'));
    }
    return getGmailThread(token, threadId);
  };

  // Gmail search results are returned to the caller; they never replace the inbox state.
  const runGmailSearch = async (q: string): Promise<EmailMessage[]> => {
    if (!token || !syncState.isOnline || offlineSavedAt !== null) {
      throw new Error('Gmail search needs a live connection.');
    }
    const { messages } = await listGmailMessages(token, { q, maxResults: 25 });
    const results = await Promise.allSettled(messages.slice(0, 15).map((m) => getGmailMessage(token, m.id)));
    const fetched = results.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []));
    if (fetched.length < Math.min(messages.length, 15)) {
      notify(`Search: ${Math.min(messages.length, 15) - fetched.length} result(s) could not be loaded.`, 'warn');
    }
    const cache = loadClassificationCache();
    return fetched.map((e) => (cache[e.id] ? { ...e, classification: cache[e.id] } : e));
  };

  const handleCreateDraft = async (
    to: string,
    subject: string,
    body: string,
    threadId: string,
    replyTo?: ReplyHeaders
  ) => {
    if (!token || !syncState.isOnline || offlineSavedAt !== null) {
      throw new Error('Not connected to Gmail: the draft was not created.');
    }
    await createGmailDraft(token, { to, subject, body, threadId, ...replyTo });
    recordLog({
      actionType: 'DRAFT_CREATED',
      description: `Created draft in Gmail to ${to}: "${subject}"`,
      threadId,
      status: 'executed',
    });
  };

  const handleSendMessage = async (
    to: string,
    subject: string,
    body: string,
    threadId: string,
    replyTo?: ReplyHeaders
  ) => {
    if (!token || !syncState.isOnline || offlineSavedAt !== null) {
      throw new Error('Not connected to Gmail: the message was not sent.');
    }
    return new Promise<void>((resolve, reject) => {
      setConfirmDialog({
        isOpen: true,
        title: 'Approve & Send Email',
        description: `Are you sure you want to send this email to ${to}? This will immediately transmit the message via your Gmail account.`,
        details: [`Recipient: ${to}`, `Subject: ${subject}`, `Excerpt: ${body.slice(0, 100)}...`],
        isDestructive: false,
        actionLabel: 'Confirm & Send',
        // Cancelling must settle the promise or the composer stays stuck in "submitting".
        onCancel: () => {
          const cancelled = new Error('Send cancelled. Nothing was sent.');
          cancelled.name = 'SendCancelled';
          reject(cancelled);
        },
        onConfirm: async () => {
          setConfirmDialog((prev) => ({ ...prev, isOpen: false }));
          try {
            await sendGmailMessage(token, { to, subject, body, threadId, ...replyTo });
            recordLog({
              actionType: 'MESSAGE_SENT',
              description: `Sent email via Gmail to ${to}: "${subject}"`,
              threadId,
              status: 'executed',
            });
            resolve();
          } catch (err) {
            reject(err);
          }
        },
      });
    });
  };

  const handleSaveCorrection = (
    emailId: string,
    newCategory: EmailCategory,
    newPriority: PriorityLevel,
    alwaysPrioritize: boolean,
    neverArchive: boolean
  ) => {
    const targetEmail = emails.find((e) => e.id === emailId);
    if (!targetEmail) return;

    const updatedClass = {
      ...(targetEmail.classification || {
        action_required: false,
        action: null,
        repository: null,
        pr_number: null,
        confidence: 1.0,
        suggested_label: `KAIRO/${newCategory}`,
        analyzedAt: new Date().toISOString(),
      }),
      category: newCategory,
      priority: newPriority,
      source: 'user_override' as const,
      reason: `User corrected to ${newCategory} (P${newPriority})`,
    };

    setEmails((prev) =>
      prev.map((e) => (e.id === emailId ? { ...e, classification: updatedClass } : e))
    );

    const cache = loadClassificationCache();
    cache[emailId] = updatedClass;
    saveClassificationCache(cache);

    const newPrefs = { ...preferences };
    if (alwaysPrioritize) {
      newPrefs.alwaysPrioritizeSenders = Array.from(
        new Set([...newPrefs.alwaysPrioritizeSenders, targetEmail.fromAddress.toLowerCase()])
      );
    }
    if (neverArchive) {
      newPrefs.neverArchiveSenders = Array.from(
        new Set([...newPrefs.neverArchiveSenders, targetEmail.fromAddress.toLowerCase()])
      );
    }
    setPreferences(newPrefs);
    saveUserPreferences(newPrefs);

    const log = recordAuditLog({
      actionType: 'CLASSIFICATION_CORRECTED',
      description: `User corrected "${targetEmail.subject}" to ${newCategory} (P${newPriority}) and updated sender rules only where you asked`,
      messageId: emailId,
      status: 'executed',
    });
    setAuditLogs((prev) => [log, ...prev]);
  };

  const handleCompleteFirstRun = async (
    createLabels: boolean,
    enableDryRun: boolean
  ) => {
    setOnboardingCompleted(true);
    const updatedPrefs = { ...preferences, dryRunMode: enableDryRun };
    setPreferences(updatedPrefs);
    saveUserPreferences(updatedPrefs);

    if (createLabels && token) {
      await handleProvisionLabels();
    }
  };

  const handleExecuteChatAction = async (action: ChatSuggestedAction) => {
    if (action.actionType === 'create_draft') {
      const { to, subject, body, threadId } = action.payload;
      await handleCreateDraft(to, subject, body, threadId);
    } else if (action.actionType === 'archive') {
      const emailId = action.payload.emailId;
      const target = emails.find((e) => e.id === emailId);
      if (target) handleArchiveEmail(target);
    } else if (action.actionType === 'apply_label') {
      const { emailId, labelName } = action.payload;
      const target = emails.find((e) => e.id === emailId);
      if (target && labelName) await handleApplyLabel(target, labelName);
    } else if (action.actionType === 'open_thread') {
      const emailId = action.payload.emailId;
      const target = emails.find((e) => e.id === emailId);
      if (target) setSelectedEmail(target);
    }
  };

  // Signed-out visitors get the welcome page only -- never the workspace shell.
  if (connectionState === 'DISCONNECTED') {
    return (
      <WelcomeScreen
        onSignIn={handleSignIn}
        isSigningIn={isSigningIn}
        authError={authError}
        authConfigured={isAuthConfigured}
      />
    );
  }

  const priorityCount = emails.filter((e) => (e.classification?.priority ?? 3) <= 1).length;
  const { groups: navGroups, more: navMore, note: navNote } = buildNavModel(priorityCount, mailboxProfile);
  const flatNav = [...navGroups.flatMap((g) => g.items), ...navMore];
  const activeLabel = flatNav.find((n) => n.id === activeTab)?.label ?? (activeTab === 'more' ? 'More' : 'KAIRO');

  const commands: Command[] = [
    ...navGroups.flatMap((g) =>
      g.items.map((n) => ({ id: `go-${n.id}`, label: n.label, group: g.title, hint: `Go to · ${g.title}`, run: () => setActiveTab(n.id) }))
    ),
    ...navMore.map((n) => ({ id: `go-${n.id}`, label: n.label, group: 'More areas', hint: 'Go to · More areas', run: () => setActiveTab(n.id) })),
    { id: 'sync', label: 'Sync mail now', group: 'Action', hint: 'Action', run: () => syncNow() },
    { id: 'theme-light', label: 'Theme: light', group: 'Appearance', hint: 'Appearance', run: () => setTheme('light') },
    { id: 'theme-dark', label: 'Theme: dark', group: 'Appearance', hint: 'Appearance', run: () => setTheme('dark') },
    { id: 'devices', label: 'Manage devices', group: 'Account', hint: 'Account', run: () => setShowDevicesModal(true) },
  ];

  const isAuthError = connectionState === 'AUTH_ERROR';

  return (
    <div className="flex h-dvh w-screen overflow-hidden bg-[var(--color-canvas)] text-[var(--color-text-primary)] font-sans antialiased">
      <a href="#main-content" className="skip-link">
        Skip to content
      </a>

      {isMobileMenuOpen && (
        <div
          aria-hidden="true"
          onClick={() => setIsMobileMenuOpen(false)}
          className="kairo-overlay fixed inset-0 z-30 bg-black/45 md:hidden"
        />
      )}

      <Sidebar
        groups={navGroups}
        more={navMore}
        note={navNote}
        activeTab={activeTab}
        collapsed={isSidebarCollapsed}
        mobileOpen={isMobileMenuOpen}
        inert={isMobileViewport && !isMobileMenuOpen}
        onSelect={(id) => {
          setActiveTab(id);
          setIsMobileMenuOpen(false);
        }}
        onToggleCollapsed={() => setIsSidebarCollapsed(!isSidebarCollapsed)}
        onCloseMobile={() => setIsMobileMenuOpen(false)}
        onOpenCommandMenu={() => setShowCommandMenu(true)}
        account={user ? { name: user.displayName || 'Signed in', email: user.email || '' } : null}
        onSignOut={handleSignOut}
      />

      <div className="flex h-full min-w-0 flex-1 flex-col overflow-hidden">
        <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-[var(--color-border)] bg-[var(--color-canvas)] px-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-2">
            <button
              onClick={() => setIsMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              aria-expanded={isMobileMenuOpen}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-hover)] md:hidden"
            >
              <List className="h-5 w-5" aria-hidden />
            </button>
            <h1 className="truncate text-base font-semibold tracking-tight">{activeLabel}</h1>
          </div>

          <div className="flex min-w-0 items-center gap-2">
            <StatusChip
              connectionState={connectionState}
              account={gmailProfile?.emailAddress || user?.email || null}
              messagesTotal={gmailProfile ? gmailProfile.messagesTotal : null}
              offlineSavedAt={offlineSavedAt}
            />
            <button
              onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              title={theme === 'dark' ? 'Light mode' : 'Dark mode'}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-[var(--color-text-secondary)] transition-colors duration-300 hover:bg-[var(--color-surface-hover)] hover:text-[var(--color-text-primary)]"
            >
              {theme === 'dark' ? <Sun className="h-5 w-5" aria-hidden /> : <Moon className="h-5 w-5" aria-hidden />}
            </button>
            <button
              onClick={() => setShowDevicesModal(true)}
              aria-label="Manage devices"
              title="Manage devices"
              className="hidden h-9 w-9 shrink-0 items-center justify-center rounded-md text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-hover)] hover:text-[var(--color-text-primary)] sm:flex"
            >
              <DeviceMobile className="h-5 w-5" aria-hidden />
            </button>
            {connectionState === 'LIVE_CONNECTED' && (
              <button
                onClick={() => token && loadRealGmailData(token)}
                disabled={isSyncing}
                aria-label={isSyncing ? 'Syncing' : 'Sync now'}
                title="Sync now"
                className="flex h-9 shrink-0 items-center gap-2 rounded-md bg-[var(--color-surface-secondary)] px-2.5 text-sm font-semibold hover:bg-[var(--color-surface-hover)] disabled:opacity-60 sm:px-3"
              >
                <ArrowsClockwise className={`h-4 w-4 ${isSyncing ? 'animate-spin' : ''}`} aria-hidden />
                <span className="hidden sm:inline">{isSyncing ? 'Syncing' : 'Sync'}</span>
              </button>
            )}
          </div>
        </header>

        <OfflineSyncBanner
          isOnline={syncState.isOnline}
          lastSyncedTimestamp={syncState.lastSyncedTimestamp}
          pendingQueueCount={syncState.pendingQueue.length}
          onManualSync={syncNow}
          isSyncing={isSyncing}
          cachedSavedAt={offlineSavedAt}
        />

        <main id="main-content" tabIndex={-1} className="flex-1 overflow-y-auto px-4 py-6 pb-28 outline-none sm:px-8 md:pb-8">
          <div className="mx-auto max-w-[1280px]">
            {isAuthError && authError && activeTab !== 'overview' && (
              <div role="alert" className="mb-6 flex flex-col gap-2 rounded-lg bg-[var(--color-surface-main)] p-4 text-sm sm:flex-row sm:items-center sm:justify-between">
                <span className="flex items-start gap-2">
                  <WarningCircle className="mt-0.5 h-5 w-5 shrink-0 text-[var(--color-error)]" aria-hidden />
                  <span>{authError}</span>
                </span>
                <button
                  onClick={() => setActiveTab('overview')}
                  className="inline-flex h-9 shrink-0 items-center self-start rounded-md bg-[var(--color-surface-secondary)] px-3 font-semibold hover:bg-[var(--color-surface-hover)] sm:self-auto"
                >
                  See options
                </button>
              </div>
            )}

            {activeTab === 'overview' && (
              <OverviewView
                emails={emails}
                ossItems={ossItems}
                briefing={briefing}
                isGeneratingBriefing={isGeneratingBriefing}
                onRefreshBriefing={() => generateBriefingForEmails(emails, user?.email || undefined)}
                onSelectEmail={setSelectedEmail}
                onNavigateTab={setActiveTab}
                dryRunMode={preferences.dryRunMode}
                onSync={syncNow}
                isSyncing={isSyncing}
                userName={user?.displayName?.split(' ')[0] || 'there'}
                authError={authError}
                isAuthError={isAuthError}
                onSignIn={handleSignIn}
                isSigningIn={isSigningIn}
              />
            )}

            {activeTab === 'priority' && (
              <PriorityInboxView
                emails={emails}
                onSelectEmail={setSelectedEmail}
                onOpenReply={setReplyingEmail}
                onOpenCorrection={setCorrectingEmail}
                onArchiveEmail={handleArchiveEmail}
                onSync={syncNow}
                isSyncing={isSyncing}
              />
            )}

            {activeTab === 'chat' && (
              <ChatWithKairoView
                key={user?.uid ?? 'signed-out'}
                emails={emails}
                userEmail={user?.email || null}
                preferences={preferences}
                onOpenEmail={setSelectedEmail}
                onExecuteAction={handleExecuteChatAction}
                onOpenAiSettings={() => setActiveTab('settings')}
              />
            )}

            {activeTab === 'oss' && (
              <OSSIntelligenceView ossItems={ossItems} onSelectEmail={setSelectedEmail} onSync={syncNow} isSyncing={isSyncing} />
            )}

            {activeTab === 'personal' && (
              <PersonalAcademicView
                emails={emails}
                onSelectEmail={setSelectedEmail}
                onOpenReply={setReplyingEmail}
                onSync={syncNow}
                isSyncing={isSyncing}
              />
            )}

            {activeTab === 'career' && (
              <CareerView
                emails={emails}
                onSelectEmail={setSelectedEmail}
                onOpenReply={setReplyingEmail}
                onSync={syncNow}
                isSyncing={isSyncing}
              />
            )}

            {activeTab === 'all' && (
              <AllMailView
                emails={emails}
                onSelectEmail={setSelectedEmail}
                onBatchArchive={handleBatchArchive}
                onOpenCorrection={setCorrectingEmail}
                onSync={syncNow}
                isSyncing={isSyncing}
              />
            )}

            {activeTab === 'newsletters' && (
              <NewslettersView
                emails={emails}
                onSelectEmail={setSelectedEmail}
                onBatchArchive={handleBatchArchive}
                dryRunMode={preferences.dryRunMode}
                onSync={syncNow}
                isSyncing={isSyncing}
              />
            )}

            {activeTab === 'history' && (
              <AuditLogView
                logs={auditLogs}
                onClearLogs={() =>
                  setConfirmDialog({
                    isOpen: true,
                    title: 'Clear activity log',
                    description: `Permanently delete all ${auditLogs.length} recorded operations from this device? This cannot be undone. Gmail itself is not affected.`,
                    actionLabel: 'Clear log',
                    isDestructive: true,
                    onConfirm: () => {
                      clearAuditLog();
                      setAuditLogs([]);
                      setConfirmDialog((prev) => ({ ...prev, isOpen: false }));
                    },
                  })
                }
              />
            )}

            {activeTab === 'search' && (
              <SmartSearchView emails={emails} onSelectEmail={setSelectedEmail} onExecuteGmailQuery={runGmailSearch} />
            )}

            {activeTab === 'settings' && (
              <SettingsView
                preferences={preferences}
                onUpdatePreferences={(newPrefs) => {
                  setPreferences(newPrefs);
                  saveUserPreferences(newPrefs);
                }}
                onProvisionLabels={handleProvisionLabels}
                onSortIntoLabels={handleSortIntoLabels}
                isProvisioningLabels={isProvisioningLabels}
                userEmail={user?.email || null}
                onSignOut={handleSignOut}
                theme={theme}
                onToggleTheme={setTheme}
                onOpenUsabilityTesting={() => setShowUsabilityTestingModal(true)}
              />
            )}

            {activeTab === 'more' && (
              <MobileMoreHubView
                onNavigateTab={setActiveTab}
                onOpenDevices={() => setShowDevicesModal(true)}
                focusItems={[...(navGroups.find((g) => g.title === 'Focus')?.items ?? []), ...navMore]}
                userEmail={user?.email || null}
              />
            )}
          </div>
        </main>
      </div>

      {showCommandMenu && <CommandMenu commands={commands} onClose={() => setShowCommandMenu(false)} />}

      {/* Mobile Bottom Navigation Bar (Home, Inbox, Chat, OSS, More) */}
      <MobileBottomNav
        activeTab={activeTab}
        onTabChange={setActiveTab}
        unreadCount={emails.filter((e) => e.isUnread && (e.classification?.priority ?? 9) <= 1).length}
        criticalCount={emails.filter((e) => e.classification?.priority === 0).length}
      />

      {/* Cross-Platform Device Management Modal */}
      <DeviceManagementModal
        isOpen={showDevicesModal}
        onClose={() => setShowDevicesModal(false)}
        token={token}
        idTokenFetcher={async () => (user ? user.getIdToken() : null)}
      />

      {/* Modals */}
      <ThreadDetailModal
        email={selectedEmail}
        isOpen={Boolean(selectedEmail)}
        onClose={() => setSelectedEmail(null)}
        onOpenReply={(email) => {
          setSelectedEmail(null);
          setReplyingEmail(email);
        }}
        onOpenCorrection={(email) => setCorrectingEmail(email)}
        onArchive={(email) => handleArchiveEmail(email)}
        onApplyLabel={(email, lbl) => handleApplyLabel(email, lbl)}
        onSetFlag={handleSetFlag}
        onLoadThread={loadThread}
        actionsDisabled={!syncState.isOnline || offlineSavedAt !== null}
      />

      <ReplyComposerModal
        email={replyingEmail}
        isOpen={Boolean(replyingEmail)}
        onClose={() => setReplyingEmail(null)}
        onCreateDraft={handleCreateDraft}
        onSendMessage={handleSendMessage}
      />

      <ClassificationCorrectionModal
        email={correctingEmail}
        isOpen={Boolean(correctingEmail)}
        preferences={preferences}
        onSaveCorrection={handleSaveCorrection}
        onClose={() => setCorrectingEmail(null)}
      />

      <FirstRunModal
        isOpen={showFirstRunModal}
        userEmail={user?.email || 'User'}
        emails={emails}
        onCompleteFirstRun={handleCompleteFirstRun}
        onDismiss={() => setShowFirstRunModal(false)}
      />

      <ConfirmationModal
        isOpen={confirmDialog.isOpen}
        title={confirmDialog.title}
        description={confirmDialog.description}
        actionLabel={confirmDialog.actionLabel}
        isDestructive={confirmDialog.isDestructive}
        details={confirmDialog.details}
        onConfirm={confirmDialog.onConfirm}
        onCancel={() => {
          confirmDialog.onCancel?.();
          setConfirmDialog((prev) => ({ ...prev, isOpen: false }));
        }}
      />

      {notice && (
        <div
          role={notice.tone === 'error' ? 'alert' : 'status'}
          className="kairo-dialog fixed bottom-24 left-4 right-4 z-[70] flex items-start gap-2 rounded-lg bg-[var(--color-surface-elevated)] p-3 text-sm shadow-xl dark:border dark:border-[var(--color-border)] sm:left-auto sm:max-w-sm md:bottom-6"
        >
          {notice.tone === 'ok' ? (
            <CheckCircle className="mt-0.5 h-5 w-5 shrink-0 text-[var(--color-success)]" aria-hidden />
          ) : (
            <WarningCircle
              className={`mt-0.5 h-5 w-5 shrink-0 ${notice.tone === 'error' ? 'text-[var(--color-error)]' : 'text-[var(--color-warning)]'}`}
              aria-hidden
            />
          )}
          <span className="flex-1 leading-snug">{notice.text}</span>
          <button
            onClick={() => setNotice(null)}
            aria-label="Dismiss notification"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md hover:bg-[var(--color-surface-hover)]"
          >
            <X className="h-4 w-4" aria-hidden />
          </button>
        </div>
      )}

      <UsabilityTestingModule
        isOpen={showUsabilityTestingModal}
        onClose={() => setShowUsabilityTestingModal(false)}
        userEmail={user?.email || null}
        onConnectGmail={handleSignIn}
        onNavigateTab={setActiveTab}
      />
    </div>
  );
}
