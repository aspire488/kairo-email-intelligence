import React from 'react';
import { ArrowsClockwise, Clock, WifiSlash } from '@phosphor-icons/react';

interface OfflineSyncBannerProps {
  isOnline: boolean;
  lastSyncedTimestamp: number | null;
  pendingQueueCount: number;
  /** Set when the visible mail is the stored offline copy (not live Gmail data). */
  cachedSavedAt?: number | null;
  onManualSync: () => void;
  isSyncing: boolean;
}

export const OfflineSyncBanner: React.FC<OfflineSyncBannerProps> = ({
  isOnline,
  lastSyncedTimestamp,
  pendingQueueCount,
  cachedSavedAt = null,
  onManualSync,
  isSyncing,
}) => {
  const showingCache = cachedSavedAt !== null;
  if (isOnline && pendingQueueCount === 0 && !showingCache) return null;
  const copyTime = cachedSavedAt ?? lastSyncedTimestamp;

  return (
    <div
      className={`px-4 py-2.5 border-b text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2 transition-colors ${
        !isOnline
          ? 'bg-[var(--color-surface-secondary)] border-[var(--color-brass)]/50 text-[var(--color-text-primary)]'
          : 'bg-[var(--color-surface-secondary)] border-[var(--color-forest)]/30 text-[var(--color-forest)]'
      }`}
    >
      <div className="flex items-center gap-2 font-mono-tech">
        {!isOnline || showingCache ? (
          <WifiSlash className="w-4 h-4 text-[var(--color-brass)] shrink-0" />
        ) : (
          <ArrowsClockwise className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''} shrink-0`} />
        )}
        <span role="status">
          {!isOnline || showingCache
            ? `Offline copy${copyTime ? ` from ${new Date(copyTime).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}` : ''}. Archive, label and send are disabled.`
            : 'Syncing queued actions'}
        </span>
      </div>

      <div className="flex items-center gap-3">
        {pendingQueueCount > 0 && (
          <span className="px-1.5 py-0.5 bg-[var(--color-brass)]/20 text-[var(--color-brass)] font-mono-tech text-xs rounded">
            {pendingQueueCount} queued {pendingQueueCount === 1 ? 'action' : 'actions'}
          </span>
        )}

        <button
          onClick={onManualSync}
          disabled={!isOnline || isSyncing}
          className="px-2.5 py-1 text-xs font-mono-tech bg-[var(--color-surface-main)] border border-[var(--color-border)] hover:border-[var(--color-forest)] disabled:opacity-40 flex items-center gap-1.5 rounded-md"
        >
          <Clock className="w-3 h-3" />
          <span>{isSyncing ? 'Syncing...' : showingCache ? 'Reconnect' : 'Sync now'}</span>
        </button>
      </div>
    </div>
  );
};
