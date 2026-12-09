import React, { useEffect, useState } from 'react';
import { Archive, ArrowBendUpLeft, ArrowSquareOut, CheckCircle, Clock, Envelope, GitPullRequest, Shield, SlidersHorizontal, Star, Tag, WarningCircle, X } from '@phosphor-icons/react';
import { EmailMessage, PriorityLevel } from '../types/index.ts';
import { KAIRO_STANDARD_LABELS } from '../lib/gmail.ts';
import { DialogFrame } from './DialogFrame.tsx';
import { isAutomatedSender } from '../lib/mailboxProfile.ts';

interface ThreadDetailModalProps {
  email: EmailMessage | null;
  isOpen: boolean;
  onClose: () => void;
  onOpenReply: (email: EmailMessage) => void;
  onOpenCorrection: (email: EmailMessage) => void;
  onArchive: (email: EmailMessage) => void;
  onApplyLabel: (email: EmailMessage, labelName: string) => void;
  /** Mark read/unread or star/unstar. The parent updates `email` only once Gmail confirms. */
  onSetFlag?: (email: EmailMessage, flag: 'UNREAD' | 'STARRED', on: boolean) => Promise<void>;
  /** Loads every message in the thread from Gmail. */
  onLoadThread?: (threadId: string) => Promise<EmailMessage[]>;
  /** True while offline: mutating actions are disabled. */
  actionsDisabled?: boolean;
}

export const ThreadDetailModal: React.FC<ThreadDetailModalProps> = ({
  email,
  isOpen,
  onClose,
  onOpenReply,
  onOpenCorrection,
  onArchive,
  onApplyLabel,
  onSetFlag,
  onLoadThread,
  actionsDisabled = false,
}) => {
  const [showLabelDropdown, setShowLabelDropdown] = useState(false);
  const [thread, setThread] = useState<EmailMessage[] | null>(null);
  const [threadStatus, setThreadStatus] = useState<'idle' | 'loading' | 'error'>('idle');
  const [threadError, setThreadError] = useState<string | null>(null);
  const [isFlagging, setIsFlagging] = useState(false);

  const threadId = email?.threadId;
  useEffect(() => {
    setThread(null);
    setThreadError(null);
    if (!isOpen || !threadId || !onLoadThread) {
      setThreadStatus('idle');
      return;
    }
    let cancelled = false;
    setThreadStatus('loading');
    onLoadThread(threadId)
      .then((messages) => {
        if (cancelled) return;
        setThread(messages);
        setThreadStatus('idle');
      })
      .catch((err) => {
        if (cancelled) return;
        setThreadError(err instanceof Error ? err.message : 'Could not load the full thread.');
        setThreadStatus('error');
      });
    return () => {
      cancelled = true;
    };
    // The loader identity changes on every parent render; the thread id is what matters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, threadId, actionsDisabled]);

  if (!isOpen || !email) return null;

  const classification = email.classification;
  const priority = (classification?.priority ?? 3) as PriorityLevel;

  const flag = async (which: 'UNREAD' | 'STARRED', on: boolean) => {
    if (!onSetFlag || isFlagging) return;
    setIsFlagging(true);
    try {
      await onSetFlag(email, which, on);
    } finally {
      setIsFlagging(false);
    }
  };

  const threadMessages = thread && thread.length > 0 ? thread : [email];

  const openGmail = () => {
    window.open(`https://mail.google.com/mail/u/0/#inbox/${email.threadId}`, '_blank');
  };

  return (
    <DialogFrame label="Message thread" onClose={onClose}>
      <div className="kairo-dialog rounded-lg dark:border dark:border-[var(--color-border)] w-full max-w-4xl bg-[var(--color-surface-main)] shadow-2xl flex flex-col max-h-[92vh] overflow-hidden">
        {/* Modal Top Bar */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--color-border)] bg-[var(--color-surface-secondary)]/50 rounded-lg">
          <div className="flex items-center gap-3">
            <span
              className={`font-mono-tech text-xs font-semibold ${
                priority === 0 ? 'text-[var(--color-oxide)]' : 'text-[var(--color-forest)]'
              }`}
            >
              {classification ? `P${priority} · ${classification.category}` : 'Unsorted'}
            </span>{classification && (<>
            <span className="text-[var(--color-border)]">·</span>
            <span className="font-mono-tech text-xs text-[var(--color-text-secondary)]">
              {Math.round((classification?.confidence ?? 0.88) * 100)}% Confidence
            </span></>)}
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={openGmail}
              className="px-2.5 py-1 text-xs text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] border border-[var(--color-border)] flex items-center gap-1.5 transition-colors rounded-md"
              title="Open conversation in Gmail"
            >
              <span>Open in Gmail</span>
              <ArrowSquareOut className="w-3 h-3" />
            </button>
            <button
              onClick={onClose}
              className="text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] p-1.5"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Action Toolbar */}
        <div className="px-6 py-3 border-b border-[var(--color-border)] bg-[var(--color-surface-main)] flex flex-wrap items-center justify-between gap-2 text-xs rounded-md">
          <div className="flex items-center gap-2">
            {!isAutomatedSender(email) && (
              <button
                onClick={() => onOpenReply(email)}
                className="px-3 py-1.5 bg-[var(--color-forest)] text-[var(--color-canvas)] font-medium flex items-center gap-1.5 hover:opacity-90 transition-opacity"
              >
                <ArrowBendUpLeft className="w-3.5 h-3.5" />
                <span>Draft reply</span>
              </button>
            )}

            <div className="relative">
              <button
                onClick={() => setShowLabelDropdown(!showLabelDropdown)}
                disabled={actionsDisabled}
                className="disabled:opacity-50 px-3 py-1.5 border border-[var(--color-border)] text-[var(--color-text-primary)] hover:border-[var(--color-forest)] flex items-center gap-1.5 transition-colors rounded-lg"
              >
                <Tag className="w-3.5 h-3.5 text-[var(--color-text-secondary)]" />
                <span>Apply Label</span>
              </button>

              {showLabelDropdown && (
                <div className="absolute left-0 mt-1 w-56 bg-[var(--color-surface-main)] border border-[var(--color-border)] shadow-xl py-1 z-30 max-h-60 overflow-y-auto">
                  <div className="px-3 py-1 text-xs text-[var(--color-text-secondary)] font-mono-tech">
                    KAIRO Label Taxonomy
                  </div>
                  {KAIRO_STANDARD_LABELS.map((lbl) => (
                    <button
                      key={lbl}
                      onClick={() => {
                        onApplyLabel(email, lbl);
                        setShowLabelDropdown(false);
                      }}
                      className="w-full text-left px-3 py-1.5 text-xs text-[var(--color-text-primary)] hover:bg-[var(--color-surface-hover)] font-mono-tech truncate rounded-md"
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <button
              onClick={() => onArchive(email)}
              disabled={actionsDisabled}
              className="disabled:opacity-50 px-3 py-1.5 border border-[var(--color-border)] text-[var(--color-text-primary)] hover:border-[var(--color-forest)] flex items-center gap-1.5 transition-colors rounded-lg"
            >
              <Archive className="w-3.5 h-3.5 text-[var(--color-text-secondary)]" />
              <span>Archive</span>
            </button>

            {onSetFlag && (
              <>
                <button
                  onClick={() => flag('UNREAD', !email.isUnread)}
                  disabled={actionsDisabled || isFlagging}
                  className="px-3 py-1.5 border border-[var(--color-border)] text-[var(--color-text-primary)] hover:border-[var(--color-forest)] flex items-center gap-1.5 transition-colors disabled:opacity-50 rounded-lg"
                >
                  <Envelope className="w-3.5 h-3.5 text-[var(--color-text-secondary)]" />
                  <span>{email.isUnread ? 'Mark read' : 'Mark unread'}</span>
                </button>
                <button
                  onClick={() => flag('STARRED', !email.isStarred)}
                  disabled={actionsDisabled || isFlagging}
                  aria-pressed={email.isStarred}
                  className="px-3 py-1.5 border border-[var(--color-border)] text-[var(--color-text-primary)] hover:border-[var(--color-forest)] flex items-center gap-1.5 transition-colors disabled:opacity-50 rounded-lg"
                >
                  <Star className={`w-3.5 h-3.5 ${email.isStarred ? 'fill-[var(--color-brass)] text-[var(--color-brass)]' : 'text-[var(--color-text-secondary)]'}`} />
                  <span>{email.isStarred ? 'Unstar' : 'Star'}</span>
                </button>
              </>
            )}
          </div>

          <button
            onClick={() => onOpenCorrection(email)}
            className="text-xs text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] flex items-center gap-1"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>Recalibrate AI Classification</span>
          </button>
        </div>

        {/* Scrollable Content Body */}
        <div className="flex-1 overflow-y-auto p-6 sm:p-8 space-y-6">
          {/* Header Details */}
          <div>
            <h2 className="font-editorial text-2xl sm:text-3xl text-[var(--color-text-primary)] font-normal leading-snug">
              {email.subject}
            </h2>

            <div className="mt-3 pt-3 border-t border-[var(--color-border)] text-xs text-[var(--color-text-secondary)] flex flex-wrap items-baseline justify-between gap-2">
              <div className="space-y-0.5">
                <p className="text-[var(--color-text-primary)] font-medium">
                  {email.from}
                </p>
                <p className="font-mono-tech text-xs text-[var(--color-text-secondary)]">
                  To: {email.to}
                </p>
              </div>

              <div className="font-mono-tech text-xs">
                {new Date(email.date).toLocaleString(undefined, {
                  dateStyle: 'medium',
                  timeStyle: 'short',
                })}
              </div>
            </div>
          </div>

          {/* AI Synthesis Box */}
          {classification && (
            <div className="p-4 bg-[var(--color-surface-secondary)]/60 border border-[var(--color-border)] text-xs space-y-2 rounded-lg">
              <div className="flex items-center justify-between text-xs font-mono-tech">
                <span className="r text-[var(--color-text-secondary)]">
                  KAIRO Assessment
                </span>
                <span className="text-[var(--color-forest)] font-medium">
                  Source: {classification.source}
                </span>
              </div>

              {classification.key_takeaway && (
                <p className="text-[var(--color-text-primary)] font-medium leading-relaxed">
                  {classification.key_takeaway}
                </p>
              )}

              <p className="text-[var(--color-text-secondary)] leading-relaxed">
                {classification.reason}
              </p>

              {classification.action && (
                <div className="pt-2 border-t border-[var(--color-border)]/60 flex items-center gap-1.5 text-[var(--color-oxide)] font-medium">
                  <WarningCircle className="w-3.5 h-3.5 shrink-0" />
                  <span>Required Action: {classification.action}</span>
                </div>
              )}
            </div>
          )}

          {/* Email Body Text */}
          {threadStatus === 'loading' && (
            <p role="status" className="text-xs font-mono-tech text-[var(--color-text-secondary)]">Loading full thread...</p>
          )}
          {threadStatus === 'error' && (
            <p role="alert" className="text-xs font-mono-tech text-[var(--color-oxide)]">
              Showing this message only. {threadError}
            </p>
          )}
          {threadMessages.length > 1 && (
            <p className="text-xs font-mono-tech text-[var(--color-text-secondary)]">
              {threadMessages.length} messages in this conversation
            </p>
          )}
          {threadMessages.map((m) => (
            <article key={m.id} className="space-y-2">
              {threadMessages.length > 1 && (
                <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs font-mono-tech text-[var(--color-text-secondary)] border-t border-[var(--color-border)] pt-3">
                  <span className="text-[var(--color-text-primary)] font-medium">{m.from}</span>
                  <span>{new Date(m.date).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}</span>
                </div>
              )}
              <div className="prose prose-sm max-w-none text-sm text-[var(--color-text-primary)] font-sans leading-relaxed whitespace-pre-wrap">
                {m.bodyText || m.snippet}
              </div>
            </article>
          ))}
        </div>
      </div>
    </DialogFrame>
  );
};
