import { describe, expect, it } from 'vitest';
import { decodeHtmlEntities, parseGmailMessage } from '../src/lib/gmail.ts';
import { deterministicClassify } from '../src/lib/deterministic.ts';

describe('decodeHtmlEntities (regression: live Gmail snippets showed &#39;)', () => {
  it('decodes numeric, hex and named entities once', () => {
    expect(decodeHtmlEntities('didn&#39;t &quot;x&quot; &lt;b&gt; a&amp;b &#x2014; &amp;lt;')).toBe('didn\'t "x" <b> a&b — &lt;');
  });
  it('leaves unknown or invalid entities alone', () => {
    expect(decodeHtmlEntities('&bogus; &#0; &#99999999;')).toBe('&bogus; &#0; &#99999999;');
  });
  it('is applied to parsed Gmail snippets', () => {
    const msg = parseGmailMessage({ id: '1', threadId: 't', snippet: 'You&#39;re in', payload: { headers: [] } });
    expect(msg.snippet).toBe("You're in");
  });
});

describe('security classification (regression: data-sharing notice marked CRITICAL)', () => {
  const base = { id: '1', threadId: 't', from: 'Google <no-reply@accounts.google.com>', fromName: 'Google', fromAddress: 'no-reply@accounts.google.com', date: '', labelIds: [] } as any;
  it('keeps a subject-level security alert at P0', () => {
    expect(deterministicClassify({ ...base, subject: 'Security alert', snippet: 'New sign-in', bodyText: 'New sign-in' })!.priority).toBe(0);
  });
  it('downgrades a body-only mention to P1', () => {
    const r = deterministicClassify({ ...base, subject: 'You shared some Google Account data with Example App Inc.', snippet: 'x', bodyText: 'Review in your security alert settings' });
    expect(r!.priority).toBe(1);
  });
});

describe('bulk mail ranking (regression: newsletters shown as P1 DIRECT)', () => {
  const raw = (labelIds: string[], headers: { name: string; value: string }[]) =>
    parseGmailMessage({
      id: 'x', threadId: 'x', labelIds, snippet: 'Happy Tuesday, legends',
      payload: { headers: [{ name: 'From', value: 'The Frontier <hello@digest.example>' }, { name: 'Subject', value: 'A data center model?' }, ...headers] },
    });

  it('ranks a mailing-list message with List-Unsubscribe as a newsletter, not important', () => {
    const r = deterministicClassify(raw(['INBOX'], [{ name: 'List-Unsubscribe', value: '<mailto:u@digest.example>' }]))!;
    expect(r.category).toBe('NEWSLETTER');
    expect(r.priority).toBeGreaterThanOrEqual(3);
  });

  it('trusts the Gmail Promotions tab', () => {
    const r = deterministicClassify(raw(['INBOX', 'CATEGORY_PROMOTIONS'], []))!;
    expect(r.category).toBe('PROMOTION');
    expect(r.priority).toBe(4);
  });

  it('returns null (unsorted) for plain mail with no signals instead of guessing important', () => {
    expect(deterministicClassify(raw(['INBOX'], []))).toBeNull();
  });
});

describe('one correction never rewrites a whole sender (live regression)', () => {
  it('ignores leftover hidden sender-category overrides', () => {
    const ci = {
      id: 'c1', threadId: 't', labelIds: [], date: '', snippet: 'workflow run', bodyText: 'x',
      from: 'Joel <notifications@github.com>', fromName: 'Joel', fromAddress: 'notifications@github.com',
      subject: '[aspire488/Pipo] Run failed: Pipo launch tracker - main (a42a69b)',
    } as any;
    const prefs = { senderCategoryOverrides: { 'notifications@github.com': 'OSS' }, alwaysPrioritizeSenders: [], neverArchiveSenders: [] } as any;
    const r = deterministicClassify(ci, prefs)!;
    expect(r.priority).toBe(1);
    expect(r.source).toBe('deterministic');
  });
});
