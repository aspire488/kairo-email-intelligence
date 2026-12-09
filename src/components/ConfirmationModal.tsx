import React from 'react';
import { DialogFrame } from './DialogFrame.tsx';

interface ConfirmationModalProps {
  isOpen: boolean;
  title: string;
  description: string;
  actionLabel?: string;
  isDestructive?: boolean;
  /** Exact targets (subject, sender) the action will touch. */
  details?: string[];
  onConfirm: () => void;
  onCancel: () => void;
}

export const ConfirmationModal: React.FC<ConfirmationModalProps> = ({
  isOpen,
  title,
  description,
  actionLabel = 'Confirm',
  isDestructive = false,
  details,
  onConfirm,
  onCancel,
}) => {
  if (!isOpen) return null;

  return (
    <DialogFrame label={title} onClose={onCancel} className="z-[60]">
      <div className="kairo-dialog w-full max-w-md rounded-lg bg-[var(--color-surface-main)] p-6 shadow-2xl dark:border dark:border-[var(--color-border)]">
        <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
        <p className="mt-2 text-sm text-[var(--color-text-secondary)]">{description}</p>

        {details && details.length > 0 && (
          <div className="mt-4 rounded-md bg-[var(--color-surface-secondary)] p-3 text-sm">
            <div className="mb-1 text-xs font-medium text-[var(--color-text-secondary)]">Affected mail</div>
            <ul className="space-y-1">
              {details.map((detail, idx) => (
                <li key={idx} className="truncate font-mono-tech text-xs" title={detail}>
                  {detail}
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="mt-6 flex items-center justify-end gap-2">
          <button
            onClick={onCancel}
            data-autofocus
            className="inline-flex h-10 items-center rounded-md bg-[var(--color-surface-secondary)] px-4 text-sm font-semibold hover:bg-[var(--color-surface-hover)]"
          >
            Cancel
          </button>
          <button
            onClick={onConfirm}
            className={`inline-flex h-10 items-center rounded-md px-4 text-sm font-semibold hover:opacity-90 ${
              isDestructive
                ? 'bg-[var(--color-vermilion)] text-[var(--color-on-vermilion)]'
                : 'bg-[var(--color-text-primary)] text-[var(--color-canvas)]'
            }`}
          >
            {actionLabel}
          </button>
        </div>
      </div>
    </DialogFrame>
  );
};
