import React from 'react';

interface EmptyStateProps {
  title: string;
  body: string;
  actionLabel?: string;
  onAction?: () => void;
  busy?: boolean;
}

/** Says what will appear here and offers one next step. */
export const EmptyState: React.FC<EmptyStateProps> = ({ title, body, actionLabel, onAction, busy }) => (
  <div className="rounded-lg bg-[var(--color-surface-main)] px-6 py-12 text-left sm:px-10">
    <h3 className="text-lg font-semibold tracking-tight text-[var(--color-text-primary)]">{title}</h3>
    <p className="mt-1 max-w-prose text-sm text-[var(--color-text-secondary)]">{body}</p>
    {actionLabel && onAction && (
      <button
        onClick={onAction}
        disabled={busy}
        className="mt-5 inline-flex h-10 items-center rounded-md bg-[var(--color-text-primary)] px-4 text-sm font-semibold text-[var(--color-canvas)] hover:opacity-90 disabled:opacity-50"
      >
        {busy ? 'Syncing' : actionLabel}
      </button>
    )}
  </div>
);

export const SkeletonRows: React.FC<{ rows?: number }> = ({ rows = 5 }) => (
  <div role="status" aria-label="Loading mail" className="space-y-3">
    {Array.from({ length: rows }).map((_, i) => (
      <div key={i} className="rounded-lg bg-[var(--color-surface-main)] p-4">
        <div className="kairo-skeleton h-4 w-2/5" />
        <div className="kairo-skeleton mt-3 h-3 w-4/5" />
      </div>
    ))}
  </div>
);
