import React, { useState, useMemo } from 'react';
import { ArrowSquareOut, CalendarBlank, CaretRight, CheckCircle, Clock, Funnel, GitPullRequest, MagnifyingGlass, Sparkle, User } from '@phosphor-icons/react';
import { EmailMessage } from '../types/index.ts';
import { apiJson } from '../lib/api.ts';
import { validateGmailQuery } from '../lib/gmailQuery.ts';

interface SmartSearchViewProps {
  emails: EmailMessage[];
  onSelectEmail: (email: EmailMessage) => void;
  /** Runs a validated Gmail query and returns the matches. Must not touch the main inbox state. */
  onExecuteGmailQuery?: (gmailQuery: string) => Promise<EmailMessage[]>;
}

const SAMPLE_QUERIES = [
  'Show all PRs awaiting my response',
  'Show failed CI notifications',
  'Find internship and job opportunities',
  'Find emails mentioning deadlines or deliverables',
  'Find maintainer replies on active pull requests',
  'Show critical security alerts',
];

export const SmartSearchView: React.FC<SmartSearchViewProps> = ({
  emails,
  onSelectEmail,
  onExecuteGmailQuery,
}) => {
  const [query, setQuery] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const [senderFilter, setSenderFilter] = useState('');
  const [dateRangeFilter, setDateRangeFilter] = useState<'all' | '24h' | '7d' | '30d'>('all');
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | 'OSS' | 'CAREER' | 'ACADEMIC' | 'CRITICAL'>('ALL');
  const [searchMetadata, setSearchMetadata] = useState<{
    gmailQuery: string;
    explanation: string;
  } | null>(null);
  const [hasSearched, setHasSearched] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [rawResults, setRawResults] = useState<EmailMessage[]>(emails);

  const handleSearch = async (targetQuery?: string) => {
    const q = targetQuery || query;
    if (!q.trim() && !senderFilter) return;

    setIsSearching(true);
    setHasSearched(true);
    setSearchError(null);

    try {
      const data = await apiJson<{
        gmailQuery: string;
        explanation: string;
        categoryFilter?: string;
        priorityFilter?: number;
      }>('/api/ai/smart-search', {
        method: 'POST',
        body: JSON.stringify({ query: q }),
      });
      // The query comes from a model: only run it once it passes the read-only operator check.
      const checked = validateGmailQuery(data.gmailQuery);
      setSearchMetadata({ ...data, gmailQuery: checked.ok ? checked.query : data.gmailQuery });

      const matched = emails.filter((email) => {
        const fullText = `${email.subject} ${email.snippet} ${email.from} ${email.bodyText}`.toLowerCase();
        const searchLower = q.toLowerCase();

        if (data.categoryFilter && email.classification?.category !== data.categoryFilter) {
          if (!searchLower.includes('pr') || email.classification?.category !== 'OSS') {
            return false;
          }
        }

        if (typeof data.priorityFilter === 'number' && email.classification?.priority !== data.priorityFilter) {
          return false;
        }

        if (searchLower.includes('ci') || searchLower.includes('fail')) {
          return fullText.includes('failed') || fullText.includes('failure') || fullText.includes('ci');
        }
        if (searchLower.includes('intern') || searchLower.includes('job') || searchLower.includes('recruit')) {
          return email.classification?.category === 'CAREER' || fullText.includes('interview') || fullText.includes('recruiting');
        }
        if (searchLower.includes('deadline') || searchLower.includes('deliverable')) {
          return fullText.includes('deadline') || fullText.includes('presentation') || fullText.includes('deliverable');
        }
        if (searchLower.includes('awaiting') || searchLower.includes('response')) {
          return email.classification?.action_required;
        }

        const words = q.toLowerCase().split(/\s+/).filter((w) => w.length > 2);
        return words.length === 0 || words.some((word) => fullText.includes(word));
      });

      setRawResults(matched);

      if (!checked.ok) {
        setSearchError(`The interpreted Gmail query was not run (${checked.reason}). Showing matches from loaded mail only.`);
      } else if (onExecuteGmailQuery) {
        try {
          setRawResults(await onExecuteGmailQuery(checked.query));
        } catch (err) {
          setSearchError(`Gmail search failed: ${err instanceof Error ? err.message : 'unknown error'}. Showing matches from loaded mail only.`);
        }
      }
    } catch (err) {
      setSearchError(`AI query translation unavailable: ${err instanceof Error ? err.message : 'unknown error'}. Showing a plain text match across loaded mail.`);
      const fallback = emails.filter((e) =>
        e.subject.toLowerCase().includes(q.toLowerCase()) ||
        e.snippet.toLowerCase().includes(q.toLowerCase()) ||
        e.from.toLowerCase().includes(q.toLowerCase())
      );
      setRawResults(fallback);
      setSearchMetadata({
        gmailQuery: q,
        explanation: `Text search across inbox messages for "${q}"`,
      });
    } finally {
      setIsSearching(false);
    }
  };

  // Client-side date and sender refinement
  const finalResults = useMemo(() => {
    return rawResults.filter((email) => {
      // Sender filter
      if (senderFilter.trim()) {
        const s = senderFilter.toLowerCase();
        if (!email.from.toLowerCase().includes(s) && !email.fromName.toLowerCase().includes(s)) {
          return false;
        }
      }

      // Category filter
      if (categoryFilter !== 'ALL') {
        if (categoryFilter === 'CRITICAL' && email.classification?.priority !== 0) return false;
        if (categoryFilter !== 'CRITICAL' && email.classification?.category !== categoryFilter) return false;
      }

      // Date range filter
      if (dateRangeFilter !== 'all') {
        const emailTime = new Date(email.date).getTime();
        const now = Date.now();
        const diffHours = (now - emailTime) / (1000 * 60 * 60);

        if (dateRangeFilter === '24h' && diffHours > 24) return false;
        if (dateRangeFilter === '7d' && diffHours > 24 * 7) return false;
        if (dateRangeFilter === '30d' && diffHours > 24 * 30) return false;
      }

      return true;
    });
  }, [rawResults, senderFilter, categoryFilter, dateRangeFilter]);

  return (
    <div className="space-y-8 max-w-6xl mx-auto pb-16">
      {/* Editorial Header */}
      <header className="border-b border-[var(--color-border)] pb-6 pt-2">
        <span className="font-mono-tech text-xs text-[var(--color-text-secondary)]">
          Unified catalog search
        </span>
        <h1 className="font-editorial text-2xl sm:text-3xl text-[var(--color-text-primary)] font-normal mt-0.5">
          Search your mail
        </h1>
        <p className="font-sans text-[var(--color-text-secondary)] text-sm mt-1 max-w-2xl">
          Search with natural phrasing, technical query parameters, or granular sender and timeframe filters.
        </p>
      </header>

      {/* Main search panel */}
      <div className="bg-[var(--color-surface-main)] border border-[var(--color-border)] p-6 space-y-5 rounded-lg">
        <div className="relative">
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
            placeholder="Search communications (e.g., 'failing CI on vite', 'internship invitations')..."
            className="w-full px-4 py-3 pl-11 text-sm bg-[var(--color-surface-secondary)]/50 border border-[var(--color-border)] focus:outline-none focus:border-[var(--color-forest)] text-[var(--color-text-primary)] placeholder:text-[var(--color-text-tertiary)] rounded-md"
          />
          <MagnifyingGlass className="w-4 h-4 absolute left-4 top-1/2 -translate-y-1/2 text-[var(--color-text-secondary)]" />

          <button
            onClick={() => handleSearch()}
            disabled={isSearching}
            className="absolute right-2 top-1/2 -translate-y-1/2 px-4 py-1.5 bg-[var(--color-forest)] text-[var(--color-canvas)] text-xs font-medium hover:opacity-90 transition-opacity disabled:opacity-50"
          >
            {isSearching ? 'Searching' : 'Search'}
          </button>
        </div>

        {/* Refinement Filters Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 text-xs">
          {/* Sender Filter Input */}
          <div>
            <label className="block font-mono-tech text-xs text-[var(--color-text-secondary)] mb-1">
              Sender Filter
            </label>
            <input
              type="text"
              value={senderFilter}
              onChange={(e) => setSenderFilter(e.target.value)}
              placeholder="e.g. github, aws, stripe..."
              className="w-full px-2.5 py-1.5 bg-[var(--color-surface-secondary)]/40 border border-[var(--color-border)] text-[var(--color-text-primary)] focus:outline-none focus:border-[var(--color-forest)] rounded-lg"
            />
          </div>

          {/* Timeframe Filter */}
          <div>
            <label className="block font-mono-tech text-xs text-[var(--color-text-secondary)] mb-1">
              Timeframe
            </label>
            <select
              value={dateRangeFilter}
              onChange={(e) => setDateRangeFilter(e.target.value as any)}
              className="w-full px-2.5 py-1.5 bg-[var(--color-surface-secondary)]/40 border border-[var(--color-border)] text-[var(--color-text-primary)] focus:outline-none focus:border-[var(--color-forest)] rounded-lg"
            >
              <option value="all">All Available Records</option>
              <option value="24h">Past 24 Hours</option>
              <option value="7d">Past 7 Days</option>
              <option value="30d">Past 30 Days</option>
            </select>
          </div>

          {/* Category Scope */}
          <div>
            <label className="block font-mono-tech text-xs text-[var(--color-text-secondary)] mb-1">
              Category Scope
            </label>
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value as any)}
              className="w-full px-2.5 py-1.5 bg-[var(--color-surface-secondary)]/40 border border-[var(--color-border)] text-[var(--color-text-primary)] focus:outline-none focus:border-[var(--color-forest)] rounded-lg"
            >
              <option value="ALL">All Categories</option>
              <option value="CRITICAL">Critical Alerts</option>
              <option value="OSS">Open Source / GitHub</option>
              <option value="CAREER">Career & Opportunities</option>
              <option value="ACADEMIC">Academic & Research</option>
            </select>
          </div>
        </div>

        {/* Suggested Queries */}
        <div className="pt-2 flex flex-wrap items-center gap-1.5">
          <span className="font-mono-tech text-xs text-[var(--color-text-secondary)] mr-1">
            Example Queries:
          </span>
          {SAMPLE_QUERIES.map((q, idx) => (
            <button
              key={idx}
              onClick={() => {
                setQuery(q);
                handleSearch(q);
              }}
              className="px-2 py-0.5 text-xs bg-[var(--color-surface-secondary)] text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] hover:border-[var(--color-forest)] border border-[var(--color-border)] transition-colors rounded-md"
            >
              {q}
            </button>
          ))}
        </div>
      </div>

      {/* Gmail Query Translation Card */}
      {searchMetadata && (
        <div className="p-4 bg-[var(--color-surface-secondary)]/50 border border-[var(--color-border)] text-xs space-y-1 font-mono-tech rounded-lg">
          <div className="flex items-center justify-between text-[var(--color-text-secondary)]">
            <span>Interpreted Gmail query</span>
            <span>{searchError ? 'Not run against Gmail' : 'Run against Gmail'}</span>
          </div>
          <p className="text-[var(--color-forest)] font-medium">
            {searchMetadata.gmailQuery}
          </p>
          <p className="font-sans text-[var(--color-text-secondary)] text-xs">
            {searchMetadata.explanation}
          </p>
        </div>
      )}

      {searchError && (
        <p role="alert" className="p-3 border border-[var(--color-oxide)] text-xs font-mono-tech text-[var(--color-oxide)] rounded-lg">
          {searchError}
        </p>
      )}

      {/* Search results */}
      <div className="space-y-3">
        <div className="flex items-baseline justify-between border-b border-[var(--color-border)] pb-2 text-xs">
          <h2 className="font-editorial text-2xl text-[var(--color-text-primary)] font-normal">
            Matching Correspondence ({finalResults.length})
          </h2>
          <span className="font-mono-tech text-[var(--color-text-secondary)]">
            {emails.length} total messages in index
          </span>
        </div>

        {finalResults.length === 0 ? (
          <div className="p-12 text-center bg-[var(--color-surface-main)] border border-[var(--color-border)] rounded-lg">
            <p className="text-lg font-semibold tracking-tight text-[var(--color-text-primary)]">
              {emails.length === 0 ? 'No mail to search yet' : 'No matching mail'}
            </p>
            <p className="text-sm text-[var(--color-text-secondary)] mt-1">
              {emails.length === 0
                ? 'Sync your mail first, then search it here.'
                : 'Try different words or reset the filters.'}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[var(--color-border)] border border-[var(--color-border)] bg-[var(--color-surface-main)] rounded-lg">
            {finalResults.map((email) => (
              <div
                key={email.id}
                onClick={() => onSelectEmail(email)}
                className="p-4 hover:bg-[var(--color-surface-hover)] cursor-pointer transition-colors flex flex-col sm:flex-row sm:items-baseline justify-between gap-3 text-xs"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center gap-2">
                    <span
                      className={`font-mono-tech text-xs ${
                        email.classification?.priority === 0
                          ? 'text-[var(--color-oxide)] font-semibold'
                          : 'text-[var(--color-forest)]'
                      }`}
                    >
                      {email.classification ? `P${email.classification.priority} · ${email.classification.category}` : 'Unsorted'}
                    </span>
                    <span className="text-[var(--color-border)]">·</span>
                    <span className="font-medium text-[var(--color-text-primary)] truncate">
                      {email.fromName}
                    </span>
                  </div>

                  <h3 className="text-sm font-medium text-[var(--color-text-primary)]">
                    {email.subject}
                  </h3>

                  <p className="text-xs text-[var(--color-text-secondary)] line-clamp-2 leading-relaxed">
                    {email.snippet}
                  </p>
                </div>

                <span className="font-mono-tech text-xs text-[var(--color-text-secondary)] shrink-0">
                  {new Date(email.date).toLocaleDateString(undefined, {
                    month: 'short',
                    day: 'numeric',
                  })}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
