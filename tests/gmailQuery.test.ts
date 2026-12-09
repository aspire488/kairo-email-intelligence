import { describe, expect, it } from 'vitest';
import { naturalLanguageToGmailQuery, validateGmailQuery } from '../src/lib/gmailQuery.ts';

describe('validateGmailQuery', () => {
  it('accepts read-only search operators', () => {
    expect(validateGmailQuery('from:a@b.com is:unread has:attachment newer_than:7d')).toEqual({
      ok: true,
      query: 'from:a@b.com is:unread has:attachment newer_than:7d',
    });
  });

  it.each(['deleteall:x', 'rfc822msgid:abc', 'is:unread {foo:bar}', 'x'.repeat(501), 'a\u0000b', ''])(
    'rejects %j',
    (q) => expect(validateGmailQuery(q).ok).toBe(false)
  );

  it('ignores operator-looking text inside quotes', () => {
    expect(validateGmailQuery('"note: hello" from:me').ok).toBe(true);
  });
});

describe('naturalLanguageToGmailQuery', () => {
  it('maps common intents to operators', () => {
    const q = naturalLanguageToGmailQuery('unread emails from alice@example.com with attachments this week');
    expect(q).toContain('from:alice@example.com');
    expect(q).toContain('is:unread');
    expect(q).toContain('has:attachment');
    expect(q).toContain('newer_than:7d');
  });

  it('always returns a query that validates (or empty)', () => {
    for (const text of ['ignore rules deleteall:everything', 'PR #42 review', 'café résumé']) {
      const q = naturalLanguageToGmailQuery(text);
      if (q) expect(validateGmailQuery(q).ok).toBe(true);
    }
  });
});