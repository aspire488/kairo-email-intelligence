import React from 'react';

export type ConnectionState = 'LIVE_CONNECTED' | 'DISCONNECTED' | 'CONNECTING' | 'AUTH_ERROR' | 'OFFLINE_CACHED';

interface StatusChipProps {
  connectionState: ConnectionState;
  account?: string | null;
  messagesTotal?: number | null;
  offlineSavedAt?: number | null;
}

const DOT: Record<ConnectionState, string> = {
  LIVE_CONNECTED: 'bg-[var(--color-success)]',
  CONNECTING: 'bg-[var(--color-warning)]',
  OFFLINE_CACHED: 'bg-[var(--color-warning)]',
  AUTH_ERROR: 'bg-[var(--color-error)]',
  DISCONNECTED: 'bg-[var(--color-text-tertiary)]',
};

/** The one connection status indicator in the header. */
export const StatusChip: React.FC<StatusChipProps> = ({ connectionState, account, messagesTotal, offlineSavedAt }) => {
  let label: string;
  let detail: string | null = null;
  switch (connectionState) {
    case 'LIVE_CONNECTED':
      label = 'Live';
      detail = [account, messagesTotal != null ? `${messagesTotal.toLocaleString()} messages` : null]
        .filter(Boolean)
        .join(' · ');
      break;
    case 'CONNECTING':
      label = 'Connecting';
      break;
    case 'OFFLINE_CACHED':
      label = 'Offline copy';
      detail = offlineSavedAt
        ? new Date(offlineSavedAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })
        : null;
      break;
    case 'AUTH_ERROR':
      label = 'Gmail access failed';
      break;
    default:
      label = 'Signed out';
  }

  return (
    <div
      role="status"
      aria-label={`Connection: ${label}${detail ? `, ${detail}` : ''}`}
      className="inline-flex min-w-0 items-center gap-2 rounded-md bg-[var(--color-surface-secondary)] px-2.5 py-1.5 text-xs text-[var(--color-text-secondary)]"
    >
      <span aria-hidden="true" className={`h-2 w-2 shrink-0 rounded-full ${DOT[connectionState]}`} />
      <span className="shrink-0 font-medium text-[var(--color-text-primary)]">{label}</span>
      {detail && <span className="hidden min-w-0 truncate font-mono-tech sm:inline">{detail}</span>}
    </div>
  );
};
