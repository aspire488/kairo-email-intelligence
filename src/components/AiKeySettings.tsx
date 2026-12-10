import React, { useEffect, useState } from 'react';
import { CheckCircle, Key, WarningCircle } from '@phosphor-icons/react';
import { apiJson, ApiError } from '../lib/api.ts';

interface AiKeyStatus {
  userKey: boolean;
  serverKey: boolean;
  available: boolean;
}

/**
 * Lets each user bring their own free Gemini key. The key is sent once to the KAIRO
 * server, checked with Google, stored encrypted against the user's account, and never
 * returned to the browser; it then works on every device the user signs into.
 */
export const AiKeySettings: React.FC<{ signedIn: boolean }> = ({ signedIn }) => {
  const [status, setStatus] = useState<AiKeyStatus | null>(null);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);

  useEffect(() => {
    if (!signedIn) return;
    apiJson<AiKeyStatus>('/api/ai/key')
      .then(setStatus)
      .catch(() => setMessage({ tone: 'error', text: 'Could not check AI setup. Is the KAIRO server reachable?' }));
  }, [signedIn]);

  const save = async () => {
    setBusy(true);
    setMessage(null);
    try {
      // A pasted .env line, quotes or line breaks around the key are dropped.
      const apiKey = draft.match(/AIza[0-9A-Za-z_-]{35}/)?.[0] ?? draft.trim();
      const next = await apiJson<Partial<AiKeyStatus>>('/api/ai/key', { method: 'PUT', body: JSON.stringify({ apiKey }) });
      setStatus((s) => ({ userKey: false, serverKey: false, available: false, ...s, ...next }));
      setDraft('');
      setMessage({ tone: 'ok', text: 'Key saved. AI features are on for your account on every device.' });
    } catch (err) {
      setMessage({ tone: 'error', text: err instanceof ApiError ? err.message : 'Could not save the key. Try again.' });
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    setBusy(true);
    setMessage(null);
    try {
      const next = await apiJson<Partial<AiKeyStatus>>('/api/ai/key', { method: 'DELETE' });
      setStatus((s) => ({ userKey: false, serverKey: false, available: false, ...s, ...next }));
      setMessage({ tone: 'ok', text: 'Your key was removed from KAIRO.' });
    } catch {
      setMessage({ tone: 'error', text: 'Could not remove the key. Try again.' });
    } finally {
      setBusy(false);
    }
  };

  const statusText = !status
    ? 'Checking…'
    : status.userKey
    ? 'On, using your own Gemini key'
    : status.serverKey
    ? "On for now, using KAIRO's shared key"
    : 'Off. Add your free key below to turn on AI chat, briefings and search.';

  return (
    <section id="ai-settings" aria-labelledby="ai-heading" className="bg-[var(--color-surface-main)] border border-[var(--color-border)] p-6 space-y-5 rounded-lg">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 id="ai-heading" className="text-lg font-semibold tracking-tight text-[var(--color-text-primary)]">AI</h2>
          <p className="text-sm text-[var(--color-text-secondary)] mt-1 max-w-2xl">
            Chat, briefings and smart search use Google Gemini. Rule-based triage works without it.
          </p>
        </div>
        <span
          className={`inline-flex items-center gap-1.5 text-xs font-medium shrink-0 ${
            status?.available ? 'text-[var(--color-success)]' : 'text-[var(--color-text-secondary)]'
          }`}
        >
          {status?.available ? <CheckCircle className="w-4 h-4" /> : <Key className="w-4 h-4" />}
          {statusText}
        </span>
      </div>

      {!signedIn ? (
        <p className="text-sm text-[var(--color-text-secondary)]">Sign in to set up AI for your account.</p>
      ) : (
        <>
          {status?.userKey ? (
            <div className="flex flex-wrap items-center gap-3 text-sm text-[var(--color-text-primary)]">
              <span>Your Gemini key is saved and works on every device you sign into.</span>
              <button
                type="button"
                onClick={() => void remove()}
                disabled={busy}
                className="min-h-11 px-3 text-sm font-medium rounded-md text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] transition disabled:opacity-40"
              >
                Remove key
              </button>
            </div>
          ) : status ? (
          <>
          {status.serverKey && (
            <p className="text-sm text-[var(--color-text-secondary)] max-w-2xl">
              Everyone shares KAIRO's key, and its free allowance can run out during the day. Add your own free key so AI keeps
              working for you.
            </p>
          )}
          <ol className="text-sm text-[var(--color-text-primary)] space-y-2 list-decimal pl-5 max-w-2xl">
            <li>
              Open{' '}
              <a
                href="https://aistudio.google.com/apikey"
                target="_blank"
                rel="noopener noreferrer"
                className="font-medium underline underline-offset-2"
              >
                aistudio.google.com/apikey
              </a>{' '}
              and sign in with any Google account.
            </li>
            <li>Choose <span className="font-medium">Create API key</span>. The free tier needs no card.</li>
            <li>Copy the key (it starts with <span className="font-mono-tech">AIza</span>) and paste it below.</li>
          </ol>

          <form
            className="flex flex-col sm:flex-row gap-2 max-w-2xl"
            onSubmit={(e) => {
              e.preventDefault();
              if (draft.trim()) void save();
            }}
          >
            <label htmlFor="gemini-key" className="sr-only">
              Gemini API key
            </label>
            <input
              id="gemini-key"
              type="password"
              autoComplete="off"
              spellCheck={false}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="Paste your Gemini API key"
              className="flex-1 min-h-11 px-3 text-sm rounded-md bg-[var(--color-surface-secondary)] border border-[var(--color-border)] text-[var(--color-text-primary)] placeholder:text-[var(--color-text-tertiary)]"
            />
            <button
              type="submit"
              disabled={busy || !draft.trim()}
              className="min-h-11 px-4 text-sm font-semibold rounded-md bg-[var(--color-forest)] text-[var(--color-canvas)] hover:opacity-90 active:scale-[0.98] transition disabled:opacity-40"
            >
              {busy ? 'Checking with Google…' : 'Save key'}
            </button>
          </form>

          <p className="text-xs text-[var(--color-text-secondary)] max-w-2xl">
            Your key is checked with Google, stored encrypted on the KAIRO server against your account, and never shown again
            or stored in this browser. Requests use your own Gemini quota. You can remove it at any time.
          </p>
          </>
          ) : null}

          {message && (
            <p
              role={message.tone === 'error' ? 'alert' : 'status'}
              className={`flex items-center gap-1.5 text-sm ${message.tone === 'error' ? 'text-[var(--color-error)]' : 'text-[var(--color-success)]'}`}
            >
              {message.tone === 'error' ? <WarningCircle className="w-4 h-4" /> : <CheckCircle className="w-4 h-4" />}
              {message.text}
            </p>
          )}

        </>
      )}
    </section>
  );
};
