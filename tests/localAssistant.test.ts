import { describe, expect, it } from 'vitest';
import { answerLocally, toChatExcerpt } from '../src/lib/localAssistant.ts';
import { aggregateOSSContributions } from '../src/lib/deterministic.ts';
import type { EmailCategory, EmailMessage, PriorityLevel } from '../src/types/index.ts';

let n = 0;
function mail(subject: string, from: string, category?: EmailCategory, priority?: PriorityLevel, extra: Partial<EmailMessage> = {}): EmailMessage {
  n += 1;
  const fromAddress = from.match(/<(.+)>/)?.[1] ?? from;
  return {
    id: `m${n}`, threadId: `t${n}`, labelIds: [], snippet: 'snippet', internalDate: String(1_765_000_000_000 + n), subject, from,
    fromName: from.replace(/<.*>/, '').trim(), fromAddress, to: '', date: '', bodyText: 'x'.repeat(5000), isUnread: true,
    isStarred: false, hasAttachments: false,
    classification: category === undefined ? undefined : {
      category, priority: priority ?? 3, action_required: priority === 0, action: null, repository: null, pr_number: null,
      confidence: 0.9, reason: '', suggested_label: '', analyzedAt: '', source: 'deterministic',
    },
    ...extra,
  };
}

const inbox = [
  mail('Security alert', 'Google <no-reply@accounts.google.com>', 'CRITICAL', 0),
  mail('[aspire488/Pipo] Run failed: Pipo launch tracker - main (a42a69b)', 'Joel <notifications@github.com>', 'OSS', 2),
  mail('[firecrawl/firecrawl] Run failed: Server Test Suite - fix/x (955c28d)', 'Joel <notifications@github.com>', 'OSS', 2),
  mail('Re: [NousResearch/hermes-agent] fix(doctor): proxies (PR #148890)', 'strzhao <notifications@github.com>', 'OSS', 2),
  mail('Lunch on Friday?', 'Asha Menon <asha@example.com>', 'PERSONAL', 1),
  mail('A data center model?', 'The Frontier <hello@digest.example>', 'NEWSLETTER', 3),
];

describe('answerLocally (chat without AI)', () => {
  it('answers attention questions from classified mail, most important first, with citations', () => {
    const a = answerLocally('What needs my attention today?', inbox);
    expect(a.reply.split('\n')[1]).toContain('Security alert');
    expect(a.referencedEmailIds).toContain(inbox[0].id);
    expect(a.reply).not.toContain('A data center model?');
  });

  it('lists CI failures only', () => {
    const a = answerLocally('Any CI failures?', inbox);
    expect(a.referencedEmailIds).toEqual([inbox[1].id, inbox[2].id]);
  });

  it('finds people waiting on a reply and skips robots', () => {
    const a = answerLocally('Who do I need to reply to?', inbox);
    expect(a.referencedEmailIds).toEqual([inbox[4].id]);
  });

  it('proposes archive candidates without claiming to archive', () => {
    const a = answerLocally('What can I safely archive?', inbox);
    expect(a.reply).toMatch(/Nothing has been archived/);
    expect(a.referencedEmailIds).toContain(inbox[5].id);
  });

  it('is honest when it cannot answer', () => {
    const a = answerLocally('Write me a poem', inbox);
    expect(a.reply).toMatch(/AI answers are not configured/);
    expect(a.referencedEmailIds).toEqual([]);
  });

  it('never cites mail that is not in the inbox', () => {
    for (const q of ['attention', 'briefing', 'PR reviews', 'reply', 'archive', 'CI']) {
      const ids = new Set(inbox.map((e) => e.id));
      expect(answerLocally(q, inbox).referencedEmailIds.every((id) => ids.has(id))).toBe(true);
    }
  });

  it('bounds the excerpt sent to the AI route', () => {
    expect(toChatExcerpt(inbox[0]).bodyText.length).toBeLessThanOrEqual(1500);
  });
});

describe('aggregateOSSContributions (regression from live inbox)', () => {
  it('splits CI runs per repository and dates items from internalDate', () => {
    const items = aggregateOSSContributions(inbox);
    const repos = items.map((i) => i.repository);
    expect(repos).toContain('aspire488/Pipo');
    expect(repos).toContain('firecrawl/firecrawl');
    expect(repos).not.toContain('github/repository');
    const pr = items.find((i) => i.repository === 'NousResearch/hermes-agent')!;
    expect(pr.prNumber).toBe(148890);
    for (const i of items) expect(Number.isNaN(new Date(i.timestamp).getTime())).toBe(false);
  });
});

describe('GitHub Actions "Run failed:" subjects', () => {
  it('are marked as CI failures that need action', () => {
    const items = aggregateOSSContributions(inbox);
    const pipo = items.find((i) => i.repository === 'aspire488/Pipo')!;
    expect(pipo.ciStatus).toBe('failing');
    expect(pipo.ossStatus).toBe('ACTION_REQUIRED');
  });
});
