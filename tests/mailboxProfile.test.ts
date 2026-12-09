import { describe, expect, it } from 'vitest';
import { buildMailboxProfile } from '../src/lib/mailboxProfile.ts';
import type { EmailCategory, EmailMessage, PriorityLevel } from '../src/types/index.ts';

let n = 0;
function mail(category: EmailCategory, priority: PriorityLevel, extra: Partial<EmailMessage> = {}, actionRequired = false): EmailMessage {
  n += 1;
  return {
    id: `m${n}`, threadId: `t${n}`, labelIds: [], snippet: '', internalDate: '0', subject: 's', from: '', fromName: 'Sender',
    fromAddress: `person${n % 3}@example.com`, to: '', date: '', bodyText: '', isUnread: false, isStarred: false, hasAttachments: false,
    classification: {
      category, priority, action_required: actionRequired, action: null, repository: null, pr_number: null,
      confidence: 0.9, reason: '', suggested_label: '', analyzedAt: '', source: 'deterministic',
    },
    ...extra,
  };
}

describe('buildMailboxProfile', () => {
  it('offers only areas present in this mailbox (no OSS for a non-developer)', () => {
    const emails = [
      ...Array.from({ length: 6 }, () => mail('FINANCIAL', 1)),
      ...Array.from({ length: 10 }, () => mail('PROMOTION', 4)),
      ...Array.from({ length: 3 }, () => mail('PERSONAL', 3)),
    ];
    const profile = buildMailboxProfile(emails);
    const ids = profile.areas.map((a) => a.id);
    expect(ids).not.toContain('OSS');
    expect(ids).not.toContain('CAREER');
    // Ranked by importance, not raw volume: 6 bills outrank 10 promotions.
    expect(ids[0]).toBe('FINANCIAL');
    expect(ids).toContain('PROMOTION');
  });

  it('hides tiny areas unless they need action', () => {
    const emails = [...Array.from({ length: 40 }, () => mail('NEWSLETTER', 3)), mail('CAREER', 3), mail('ACADEMIC', 1, {}, true)];
    const profile = buildMailboxProfile(emails);
    expect(profile.areas.map((a) => a.id)).toContain('ACADEMIC');
    expect(profile.minor.map((a) => a.id)).toContain('CAREER');
  });

  it('lists people who matter and skips no-reply senders and noise', () => {
    const emails = [
      mail('PERSONAL', 1, { fromAddress: 'mum@example.com', fromName: 'Mum' }),
      mail('PERSONAL', 1, { fromAddress: 'mum@example.com', fromName: 'Mum' }),
      mail('IMPORTANT', 1, { fromAddress: 'no-reply@bank.example' }),
      mail('PROMOTION', 4, { fromAddress: 'deals@shop.example' }),
    ];
    const senders = buildMailboxProfile(emails).importantSenders.map((s) => s.address);
    expect(senders[0]).toBe('mum@example.com');
    expect(senders).not.toContain('no-reply@bank.example');
    expect(senders).not.toContain('deals@shop.example');
  });

  it('excludes newsletter senders even when they write often (regression from live inbox)', () => {
    const emails = [
      mail('IMPORTANT', 3, { fromAddress: 'hello@deeperlearning.producthunt.com', fromName: 'The Frontier by Product Hunt' }),
      mail('IMPORTANT', 3, { fromAddress: 'channing@indiehackers.com', headers: { 'list-unsubscribe': '<mailto:x@y>' } }),
      mail('PERSONAL', 1, { fromAddress: 'friend@example.com' }),
    ];
    expect(buildMailboxProfile(emails).importantSenders.map((s) => s.address)).toEqual(['friend@example.com']);
  });

  it('handles an empty or unclassified mailbox', () => {
    expect(buildMailboxProfile([])).toEqual({ sampleSize: 0, areas: [], minor: [], importantSenders: [] });
  });
});
