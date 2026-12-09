/**
 * Gmail search-expression validation shared by the app, the server (AI smart search)
 * and the standalone agent skill. Model output and user text are untrusted: only
 * read-only Gmail search operators are allowed through.
 */
export const ALLOWED_GMAIL_OPERATORS = [
  'from', 'to', 'cc', 'bcc', 'subject', 'label', 'is', 'has', 'in', 'after', 'before',
  'older_than', 'newer_than', 'filename', 'larger', 'smaller', 'category', 'list', 'deliveredto',
] as const;

export const MAX_GMAIL_QUERY_LENGTH = 500;

export type GmailQueryValidation = { ok: true; query: string } | { ok: false; reason: string };

export function validateGmailQuery(input: unknown): GmailQueryValidation {
  if (typeof input !== 'string') return { ok: false, reason: 'query must be a string' };
  const query = input.replace(/\s+/g, ' ').trim();
  if (!query) return { ok: false, reason: 'query is empty' };
  if (query.length > MAX_GMAIL_QUERY_LENGTH) return { ok: false, reason: 'query is too long' };
  if (/[\u0000-\u001f\u007f]/.test(input.replace(/[\t\n\r]/g, ' '))) return { ok: false, reason: 'query contains control characters' };
  // Strip quoted phrases so operator-looking text inside quotes is not checked.
  const unquoted = query.replace(/"[^"]*"/g, ' ');
  for (const match of unquoted.matchAll(/(?:^|[\s({-])([A-Za-z0-9_]+):/g)) {
    const op = match[1].toLowerCase();
    if (!(ALLOWED_GMAIL_OPERATORS as readonly string[]).includes(op)) {
      return { ok: false, reason: `operator "${op}:" is not allowed` };
    }
  }
  return { ok: true, query };
}

const STOP_WORDS = new Set(['show', 'me', 'find', 'all', 'the', 'my', 'emails', 'email', 'messages', 'mail', 'about', 'for', 'with', 'any', 'please', 'get', 'list', 'what', 'which']);

/** Deterministic natural-language → Gmail query fallback used when AI is unavailable. */
export function naturalLanguageToGmailQuery(text: string): string {
  const lower = text.toLowerCase();
  const parts: string[] = [];
  const from = lower.match(/\bfrom\s+([\w.@+-]+)/);
  if (from) parts.push(`from:${from[1]}`);
  if (/\bunread\b/.test(lower)) parts.push('is:unread');
  if (/\bstarred\b/.test(lower)) parts.push('is:starred');
  if (/\battachments?\b/.test(lower)) parts.push('has:attachment');
  if (/\btoday\b/.test(lower)) parts.push('newer_than:1d');
  else if (/\bthis week\b|\blast week\b|\bpast week\b/.test(lower)) parts.push('newer_than:7d');
  else if (/\bthis month\b|\blast month\b/.test(lower)) parts.push('newer_than:30d');
  if (/\b(pull request|pr|github|review)\b/.test(lower)) parts.push('from:notifications@github.com');
  const pr = lower.match(/(?:pr|pull request)\s*#?(\d+)/);
  if (pr) parts.push(`"#${pr[1]}"`);
  const consumed = /\b(from\s+[\w.@+-]+|unread|starred|attachments?|today|this week|last week|past week|this month|last month|pull request|pr|github|review|#?\d+)\b/g;
  const rest = lower
    .replace(consumed, ' ')
    .split(/[^\w@.-]+/)
    .filter((w) => w.length > 2 && !STOP_WORDS.has(w));
  parts.push(...rest.slice(0, 5));
  const query = parts.join(' ').trim();
  const checked = validateGmailQuery(query || text);
  return checked.ok ? checked.query : '';
}
