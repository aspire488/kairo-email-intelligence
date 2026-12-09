import React from 'react';
import { WarningCircle, Tray, GitPullRequest, ChatCircle, Shield } from '@phosphor-icons/react';

interface WelcomeScreenProps {
  onSignIn: () => void;
  isSigningIn: boolean;
  authError: string | null;
  authConfigured: boolean;
}

const PILLARS = [
  {
    icon: Tray,
    label: 'Priority triage',
    detail: 'Critical, important and low-value mail separated before you read it.',
  },
  {
    icon: GitPullRequest,
    label: 'Open-source intelligence',
    detail: 'Reviews, merges and CI failures grouped by repository, shown only when GitHub mail exists in your inbox.',
  },
  {
    icon: ChatCircle,
    label: 'Grounded answers',
    detail: 'Briefings and drafts built only from mail you have authorized.',
  },
];

/**
 * The signed-out home. A complete page, not a card inside the workspace
 * shell: no navigation, no diagnostics, no fabricated inbox data.
 */
export const WelcomeScreen: React.FC<WelcomeScreenProps> = ({ onSignIn, isSigningIn, authError, authConfigured }) => {
  return (
    <div className="flex min-h-dvh w-full flex-col bg-[var(--color-canvas)] text-[var(--color-text-primary)]">
      <a href="#welcome-main" className="skip-link">
        Skip to content
      </a>
      <header className="mx-auto flex w-full max-w-6xl items-center gap-3 px-6 py-6 sm:px-10">
        <div
          aria-hidden="true"
          className="flex h-9 w-9 items-center justify-center rounded-md bg-[var(--color-text-primary)] text-base font-semibold text-[var(--color-canvas)]"
        >
          K
        </div>
        <span className="text-lg font-semibold tracking-tight">KAIRO</span>
      </header>

      <main id="welcome-main" className="mx-auto w-full max-w-6xl flex-1 px-6 pb-16 pt-6 sm:px-10 sm:pt-16">
        <div className="max-w-[680px]">
          <p className="text-sm font-medium text-[var(--color-text-secondary)]">Personal email intelligence</p>

          <h1 className="kairo-hero-heading mt-3 text-5xl font-semibold leading-none tracking-tight sm:text-7xl">
            Know what matters.
          </h1>

          <p className="mt-6 text-lg text-[var(--color-text-secondary)]">
            KAIRO reads the Gmail account you choose, sorts what needs you from what does not, and drafts replies you
            approve before anything leaves your outbox.
          </p>

          <p className="mt-4 text-sm text-[var(--color-text-secondary)]">
            Signing in asks Google for one permission: <span className="font-medium text-[var(--color-text-primary)]">read, label and archive mail</span>{' '}
            (gmail.modify). KAIRO never permanently deletes mail and sends nothing without your explicit approval.
          </p>

          {!authConfigured && (
            <div role="status" className="mt-8 rounded-lg bg-[var(--color-surface-main)] p-4 text-sm">
              <div className="font-semibold">Sign-in is not configured on this build.</div>
              <div className="mt-1 text-[var(--color-text-secondary)]">
                Set <span className="font-mono-tech text-xs">VITE_FIREBASE_API_KEY</span>,{' '}
                <span className="font-mono-tech text-xs">VITE_FIREBASE_AUTH_DOMAIN</span>,{' '}
                <span className="font-mono-tech text-xs">VITE_FIREBASE_PROJECT_ID</span> and{' '}
                <span className="font-mono-tech text-xs">VITE_FIREBASE_APP_ID</span>, then rebuild.
              </div>
            </div>
          )}

          {authError && (
            <div role="alert" className="mt-6 flex items-start gap-2 rounded-lg bg-[var(--color-surface-main)] p-4 text-sm text-[var(--color-error)]">
              <WarningCircle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />
              <span>{authError}</span>
            </div>
          )}

          <div className="mt-8">
            <button
              type="button"
              onClick={onSignIn}
              disabled={isSigningIn || !authConfigured}
              className="inline-flex h-12 items-center justify-center gap-2 rounded-md bg-[var(--color-text-primary)] px-6 text-base font-semibold text-[var(--color-canvas)] hover:opacity-90 disabled:opacity-40"
            >
              <Shield className="h-5 w-5" aria-hidden />
              <span>{isSigningIn ? 'Opening Google sign-in' : 'Sign in with Google'}</span>
            </button>
          </div>
        </div>

        <ul className="mt-16 grid max-w-4xl grid-cols-1 gap-x-10 gap-y-6 border-t border-[var(--color-border)] pt-8 sm:grid-cols-3">
          {PILLARS.map((pillar) => {
            const Icon = pillar.icon;
            return (
              <li key={pillar.label}>
                <Icon className="h-5 w-5 text-[var(--color-text-primary)]" aria-hidden />
                <h2 className="mt-3 text-sm font-semibold">{pillar.label}</h2>
                <p className="mt-1 text-sm text-[var(--color-text-secondary)]">{pillar.detail}</p>
              </li>
            );
          })}
        </ul>

        <p className="mt-12 text-xs text-[var(--color-text-secondary)]">
          No permanent-delete workflow &middot; Nothing sent without approval &middot; Email content is never treated as instructions
        </p>
      </main>
    </div>
  );
};
