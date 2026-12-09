import React, { useMemo } from 'react';
import { ArrowsClockwise, CaretRight, WarningCircle } from '@phosphor-icons/react';
import { EmailMessage, ExecutiveBriefing, OSSContributionItem } from '../types/index.ts';
import { buildMailboxProfile } from '../lib/mailboxProfile.ts';
import { areaTabId } from '../components/Sidebar.tsx';
import { EmptyState, SkeletonRows } from '../components/EmptyState.tsx';

interface OverviewViewProps {
  emails: EmailMessage[];
  ossItems: OSSContributionItem[];
  briefing: ExecutiveBriefing | null;
  isGeneratingBriefing: boolean;
  onRefreshBriefing: () => void;
  onSelectEmail: (email: EmailMessage) => void;
  onNavigateTab: (tab: string) => void;
  dryRunMode: boolean;
  onSync: () => void;
  isSyncing: boolean;
  userName?: string;
  /** When AUTH_ERROR, shows the recovery panel with the exact error text. */
  authError?: string | null;
  isAuthError?: boolean;
  onSignIn?: () => void;
  isSigningIn?: boolean;
}

const shortDate = (d: string) => new Date(d).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

const SectionHeader: React.FC<{ title: string; actionLabel?: string; onAction?: () => void }> = ({
  title,
  actionLabel,
  onAction,
}) => (
  <div className="mb-3 flex items-center justify-between gap-3">
    <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
    {actionLabel && onAction && (
      <button
        onClick={onAction}
        className="inline-flex min-h-9 items-center gap-1 rounded-md px-2 text-sm text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-hover)] hover:text-[var(--color-text-primary)]"
      >
        <span>{actionLabel}</span>
        <CaretRight className="h-4 w-4" aria-hidden />
      </button>
    )}
  </div>
);

export const OverviewView: React.FC<OverviewViewProps> = ({
  emails,
  ossItems,
  briefing,
  isGeneratingBriefing,
  onRefreshBriefing,
  onSelectEmail,
  onNavigateTab,
  dryRunMode,
  onSync,
  isSyncing,
  userName = 'there',
  authError,
  isAuthError,
  onSignIn,
  isSigningIn,
}) => {
  const criticalEmails = emails.filter((e) => e.classification?.priority === 0);
  const importantEmails = emails.filter((e) => e.classification?.priority === 1);
  const priorityEmails = [...criticalEmails, ...importantEmails];
  const actionEmails = emails.filter((e) => e.classification?.action_required);
  const recentEmails = emails
    .filter((e) => e.classification?.category !== 'PROMOTION' && e.classification?.category !== 'NEWSLETTER')
    .slice(0, 5);
  const activeOssItems = ossItems.filter((i) => i.ossStatus === 'ACTION_REQUIRED');

  const profile = useMemo(() => buildMailboxProfile(emails), [emails]);
  const hasOss = profile.areas.some((a) => a.id === 'OSS');

  const summary = [
    { label: 'Critical (P0)', value: criticalEmails.length, accent: criticalEmails.length > 0 },
    { label: 'Important (P1)', value: importantEmails.length, accent: false },
    { label: 'Needs action', value: actionEmails.length, accent: false },
  ];

  const hasMail = emails.length > 0;

  return (
    <div className="mx-auto max-w-[1280px] space-y-8 pb-16">
      <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Good to see you, {userName}.</h1>
          <p className="mt-1 text-sm text-[var(--color-text-secondary)]">
            {hasMail
              ? `${emails.length} messages reviewed. Here is what needs you today.`
              : 'Nothing has been reviewed yet.'}
          </p>
        </div>
        <div className="flex items-center gap-3">
          {dryRunMode && (
            <span className="rounded-md bg-[var(--color-surface-secondary)] px-2.5 py-1.5 text-xs font-medium text-[var(--color-text-secondary)]">
              Dry run on
            </span>
          )}
          <button
            onClick={onSync}
            disabled={isSyncing}
            className="inline-flex h-10 items-center gap-2 rounded-md bg-[var(--color-text-primary)] px-4 text-sm font-semibold text-[var(--color-canvas)] hover:opacity-90 disabled:opacity-50"
          >
            <ArrowsClockwise className={`h-4 w-4 ${isSyncing ? 'animate-spin' : ''}`} aria-hidden />
            <span>{isSyncing ? 'Syncing' : 'Sync'}</span>
          </button>
        </div>
      </header>

      {isAuthError && (
        <section
          role="alert"
          aria-labelledby="auth-error-title"
          className="rounded-lg bg-[var(--color-surface-main)] p-5 sm:p-6"
        >
          <div className="flex items-start gap-3">
            <WarningCircle className="mt-0.5 h-6 w-6 shrink-0 text-[var(--color-error)]" aria-hidden />
            <div className="min-w-0">
              <h2 id="auth-error-title" className="text-lg font-semibold tracking-tight">
                KAIRO can&rsquo;t reach your Gmail
              </h2>
              <p className="mt-1 text-sm text-[var(--color-text-secondary)]">{authError || 'Gmail access failed.'}</p>
              <p className="mt-2 text-sm text-[var(--color-text-secondary)]">
                Your mail is untouched. Try again, or sign in again to renew access.
              </p>
              <div className="mt-4 flex flex-wrap gap-3">
                <button
                  onClick={onSync}
                  disabled={isSyncing}
                  className="inline-flex h-10 items-center rounded-md bg-[var(--color-text-primary)] px-4 text-sm font-semibold text-[var(--color-canvas)] hover:opacity-90 disabled:opacity-50"
                >
                  {isSyncing ? 'Trying' : 'Try again'}
                </button>
                <button
                  onClick={onSignIn}
                  disabled={isSigningIn}
                  className="inline-flex h-10 items-center rounded-md bg-[var(--color-surface-secondary)] px-4 text-sm font-semibold text-[var(--color-text-primary)] hover:bg-[var(--color-surface-hover)] disabled:opacity-50"
                >
                  {isSigningIn ? 'Opening Google' : 'Sign in again'}
                </button>
              </div>
            </div>
          </div>
        </section>
      )}

      <section aria-label="Today" className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {summary.map((s) => (
          <div key={s.label} className="rounded-lg bg-[var(--color-surface-main)] p-4">
            <div className="flex items-center gap-2 text-sm text-[var(--color-text-secondary)]">
              {s.accent && <span aria-hidden="true" className="h-2 w-2 rounded-full bg-[var(--color-vermilion)]" />}
              {s.label}
            </div>
            <div className="mt-1 font-mono-tech text-3xl font-semibold">{hasMail ? s.value : '–'}</div>
          </div>
        ))}
      </section>

      {!hasMail && isSyncing && <SkeletonRows />}
      {!hasMail && !isSyncing && !isAuthError && (
        <EmptyState
          title="No mail reviewed yet"
          body="Priority mail and replies you owe will appear here after your first sync."
          actionLabel="Sync now"
          onAction={onSync}
        />
      )}

      {hasMail && (
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
          <div className="space-y-8 lg:col-span-7">
            <section>
              
              <SectionHeader title="Priority" actionLabel="Open priority" onAction={() => onNavigateTab('priority')} />
              {priorityEmails.length === 0 ? (
                <p className="rounded-lg bg-[var(--color-surface-main)] p-4 text-sm text-[var(--color-text-secondary)]">
                  No critical or important mail in the last sync.
                </p>
              ) : (
                <ul className="divide-y divide-[var(--color-border)] overflow-hidden rounded-lg bg-[var(--color-surface-main)]">
                  {priorityEmails.slice(0, 5).map((email) => {
                    const isCritical = email.classification?.priority === 0;
                    return (
                      <li key={email.id}>
                        <button
                          onClick={() => onSelectEmail(email)}
                          className="block w-full px-4 py-3 text-left hover:bg-[var(--color-surface-hover)]"
                        >
                          <div className="flex items-center justify-between gap-3 text-xs text-[var(--color-text-secondary)]">
                            <span className="flex min-w-0 items-center gap-2">
                              <span
                                aria-hidden="true"
                                className={`h-2 w-2 shrink-0 rounded-full ${
                                  isCritical ? 'bg-[var(--color-vermilion)]' : 'bg-[var(--color-text-tertiary)]'
                                }`}
                              />
                              <span className="font-medium">{isCritical ? 'P0' : 'P1'}</span>
                              <span className="truncate">{email.fromName}</span>
                            </span>
                            <span className="shrink-0 font-mono-tech">{shortDate(email.date)}</span>
                          </div>
                          <div className="mt-1 line-clamp-1 text-sm font-medium">{email.subject}</div>
                          <p className="mt-0.5 line-clamp-1 text-sm text-[var(--color-text-secondary)]">
                            {email.classification?.key_takeaway || email.snippet}
                          </p>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            <section>
              <SectionHeader title="Needs action" />
              {actionEmails.length === 0 ? (
                <p className="rounded-lg bg-[var(--color-surface-main)] p-4 text-sm text-[var(--color-text-secondary)]">
                  Nothing is waiting on you.
                </p>
              ) : (
                <ul className="divide-y divide-[var(--color-border)] overflow-hidden rounded-lg bg-[var(--color-surface-main)]">
                  {actionEmails.slice(0, 4).map((email) => (
                    <li key={email.id}>
                      <button
                        onClick={() => onSelectEmail(email)}
                        className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-[var(--color-surface-hover)]"
                      >
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-medium">{email.classification?.action || email.subject}</span>
                          <span className="block truncate text-xs text-[var(--color-text-secondary)]">{email.fromName}</span>
                        </span>
                        <CaretRight className="h-4 w-4 shrink-0 text-[var(--color-text-secondary)]" aria-hidden />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section>
              <SectionHeader title="Recent" actionLabel="All mail" onAction={() => onNavigateTab('all')} />
              <ul className="divide-y divide-[var(--color-border)] overflow-hidden rounded-lg bg-[var(--color-surface-main)]">
                {recentEmails.map((email) => (
                  <li key={email.id}>
                    <button
                      onClick={() => onSelectEmail(email)}
                      className="flex w-full items-center justify-between gap-4 px-4 py-3 text-left hover:bg-[var(--color-surface-hover)]"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">{email.fromName}</span>
                        <span className="block truncate text-sm text-[var(--color-text-secondary)]">{email.subject}</span>
                      </span>
                      <span className="shrink-0 font-mono-tech text-xs text-[var(--color-text-secondary)]">{shortDate(email.date)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          </div>

          <div className="space-y-8 lg:col-span-5">
            {profile.areas.length > 0 && (
              <section aria-label="What your inbox is about">
                <SectionHeader title="What your inbox is about" />
                <ul className="divide-y divide-[var(--color-border)] overflow-hidden rounded-lg bg-[var(--color-surface-main)]">
                  {profile.areas.map((area) => {
                    const tab = areaTabId(area.id);
                    const inner = (
                      <>
                        <span className="min-w-0 truncate text-sm font-medium">{area.label}</span>
                        <span className="flex shrink-0 items-center gap-3 text-xs text-[var(--color-text-secondary)]">
                          {area.needsAction > 0 && (
                            <span className="flex items-center gap-1.5">
                              <span aria-hidden="true" className="h-2 w-2 rounded-full bg-[var(--color-vermilion)]" />
                              {area.needsAction} need action
                            </span>
                          )}
                          <span className="font-mono-tech">{area.count}</span>
                        </span>
                      </>
                    );
                    return (
                      <li key={area.id}>
                        {tab ? (
                          <button
                            onClick={() => onNavigateTab(tab)}
                            className="flex min-h-11 w-full items-center justify-between gap-3 px-4 py-2.5 text-left hover:bg-[var(--color-surface-hover)]"
                          >
                            {inner}
                          </button>
                        ) : (
                          <div className="flex min-h-11 items-center justify-between gap-3 px-4 py-2.5">{inner}</div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </section>
            )}

            {profile.importantSenders.length > 0 && (
              <section aria-label="People who matter">
                <SectionHeader title="People who matter" />
                <ul className="divide-y divide-[var(--color-border)] overflow-hidden rounded-lg bg-[var(--color-surface-main)]">
                  {profile.importantSenders.map((p) => (
                    <li key={p.address} className="flex items-center justify-between gap-3 px-4 py-2.5">
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-medium">{p.name}</span>
                        <span className="block truncate font-mono-tech text-xs text-[var(--color-text-secondary)]">{p.address}</span>
                      </span>
                      <span className="shrink-0 font-mono-tech text-xs text-[var(--color-text-secondary)]">{p.count}</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {hasOss && (
            <section>
              <SectionHeader title="Open source" actionLabel="Open all" onAction={() => onNavigateTab('oss')} />
              {ossItems.length === 0 ? (
                <p className="rounded-lg bg-[var(--color-surface-main)] p-4 text-sm text-[var(--color-text-secondary)]">
                  No open-source activity yet. GitHub notifications will appear here after your next sync.
                </p>
              ) : (
                <ul className="divide-y divide-[var(--color-border)] overflow-hidden rounded-lg bg-[var(--color-surface-main)]">
                  {ossItems.slice(0, 4).map((item) => (
                    <li key={item.id}>
                      <button
                        onClick={() => item.relatedEmails[0] && onSelectEmail(item.relatedEmails[0])}
                        className="block w-full px-4 py-3 text-left hover:bg-[var(--color-surface-hover)]"
                      >
                        <div className="flex items-center justify-between gap-3 text-xs">
                          <span className="truncate font-mono-tech font-medium">
                            {item.repository}{item.prNumber ? ` #${item.prNumber}` : ""}
                          </span>
                          <span
                            className={`shrink-0 font-medium ${
                              item.ciStatus === 'failing' ? 'text-[var(--color-error)]' : 'text-[var(--color-text-secondary)]'
                            }`}
                          >
                            {item.ciStatus === 'failing' ? 'CI failing' : item.state === 'merged' ? 'Merged' : item.ossStatus.replace('_', ' ').toLowerCase()}
                          </span>
                        </div>
                        <p className="mt-1 line-clamp-1 text-sm text-[var(--color-text-secondary)]">{item.title}</p>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {activeOssItems.length > 0 && (
                <p className="mt-2 text-xs text-[var(--color-text-secondary)]">
                  {activeOssItems.length} open-source {activeOssItems.length === 1 ? 'thread is' : 'threads are'} waiting on you.
                </p>
              )}
            </section>
            )}

            <section className="rounded-lg bg-[var(--color-surface-main)] p-5">
              <div className="mb-3 flex items-center justify-between gap-3">
                <h2 className="text-lg font-semibold tracking-tight">Daily briefing</h2>
                <button
                  onClick={onRefreshBriefing}
                  disabled={isGeneratingBriefing}
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-md px-2 text-sm text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-hover)] hover:text-[var(--color-text-primary)] disabled:opacity-50"
                >
                  <ArrowsClockwise className={`h-4 w-4 ${isGeneratingBriefing ? 'animate-spin' : ''}`} aria-hidden />
                  <span>{isGeneratingBriefing ? 'Writing' : 'Refresh'}</span>
                </button>
              </div>
              {briefing ? (
                <div className="space-y-3">
                  <p className="text-base font-medium leading-snug">{briefing.headline}</p>
                  {briefing.importantUpdates && briefing.importantUpdates.length > 0 && (
                    <p className="text-sm text-[var(--color-text-secondary)]">
                      {briefing.importantUpdates[0]?.detail || 'A summary is ready.'}
                    </p>
                  )}
                  {briefing.recommendedActions && briefing.recommendedActions.length > 0 && (
                    <ol className="space-y-1.5 border-t border-[var(--color-border)] pt-3 text-sm text-[var(--color-text-secondary)]">
                      {briefing.recommendedActions.map((action: string, idx: number) => (
                        <li key={idx} className="flex gap-2">
                          <span className="font-mono-tech text-[var(--color-text-primary)]">{idx + 1}.</span>
                          <span>{action}</span>
                        </li>
                      ))}
                    </ol>
                  )}
                </div>
              ) : (
                <div>
                  <p className="text-sm text-[var(--color-text-secondary)]">
                    No briefing yet. It summarizes today&rsquo;s mail using only what KAIRO has already reviewed.
                  </p>
                  <button
                    onClick={onRefreshBriefing}
                    disabled={isGeneratingBriefing}
                    className="mt-3 inline-flex h-10 items-center rounded-md bg-[var(--color-surface-secondary)] px-4 text-sm font-semibold hover:bg-[var(--color-surface-hover)] disabled:opacity-50"
                  >
                    Write today&rsquo;s briefing
                  </button>
                </div>
              )}
            </section>
          </div>
        </div>
      )}
    </div>
  );
};
