import { describe, expect, it } from 'vitest';
import {
  aggregateOSSContributions,
  detectDuplicateEmails,
  deterministicClassify,
} from '../src/lib/deterministic.ts';
import type { EmailMessage, EmailClassification } from '../src/types/index.ts';

function email(partial: Partial<EmailMessage> & { from?: string; subject?: string }): EmailMessage {
  const from = partial.from ?? 'someone@example.com';
  const addressMatch = from.match(/<([^>]+)>/);
  return {
    id: partial.id ?? 'm1',
    threadId: partial.threadId ?? 't1',
    labelIds: partial.labelIds ?? ['INBOX'],
    snippet: partial.snippet ?? '',
    internalDate: partial.internalDate ?? String(Date.now()),
    subject: partial.subject ?? 'Hello',
    from,
    fromName: partial.fromName ?? from.split('<')[0].trim(),
    fromAddress: partial.fromAddress ?? (addressMatch ? addressMatch[1] : from),
    to: partial.to ?? 'me@example.com',
    date: partial.date ?? new Date().toISOString(),
    bodyText: partial.bodyText ?? '',
    isUnread: partial.isUnread ?? true,
    isStarred: partial.isStarred ?? false,
    hasAttachments: partial.hasAttachments ?? false,
    headers: partial.headers,
    classification: partial.classification,
  };
}

describe('deterministicClassify — priority model', () => {
  it('classifies a security alert as P0 critical', () => {
    const result = deterministicClassify(
      email({ subject: 'Security alert: new sign-in to your account', from: 'no-reply@accounts.google.com' })
    );
    expect(result?.category).toBe('CRITICAL');
    expect(result?.priority).toBe(0);
    expect(result?.action_required).toBe(true);
    expect(result?.source).toBe('deterministic');
  });

  it('classifies financial billing failure as P0 critical', () => {
    const result = deterministicClassify(email({ subject: 'Payment failed for your subscription' }));
    expect(result?.category).toBe('CRITICAL');
    expect(result?.priority).toBe(0);
  });

  it('classifies an impersonated mailbox threat as P5 suspicious', () => {
    const result = deterministicClassify(
      email({
        from: 'Google Admin <admin@google-security.xyz>',
        fromName: 'Google Admin',
        subject: 'Mailbox quota exceeded',
        bodyText: 'Verify your identity to restore your mailbox',
      })
    );
    expect(result?.category).toBe('SUSPICIOUS');
    expect(result?.priority).toBe(5);
    expect(result?.suggested_label).toBe('KAIRO/SPAM-REVIEW');
  });

  it('classifies recruiter outreach as P1 career', () => {
    const result = deterministicClassify(
      email({ from: 'Recruiting <talent@careers.example.com>', subject: 'Interview invitation for backend role' })
    );
    expect(result?.category).toBe('CAREER');
    expect(result?.priority).toBe(1);
  });

  it('classifies university mail as academic', () => {
    const result = deterministicClassify(email({ from: 'registrar@university.edu', subject: 'Final exam schedule' }));
    expect(result?.category).toBe('ACADEMIC');
  });

  it('classifies marketing as low-value promotion', () => {
    const result = deterministicClassify(
      email({ from: 'Deals <marketing@shop.example>', subject: 'Limited time only: 40% off everything' })
    );
    expect(result?.category).toBe('PROMOTION');
    expect(result?.priority).toBe(4);
    expect(result?.action_required).toBe(false);
  });

  it('classifies digests as newsletter', () => {
    const result = deterministicClassify(email({ subject: 'Weekly newsletter: edition #42' }));
    expect(result?.category).toBe('NEWSLETTER');
    expect(result?.priority).toBe(3);
  });

  it('returns null for ambiguous personal mail so Gemini can reason about it', () => {
    const result = deterministicClassify(
      email({ from: 'friend@example.com', subject: 'lunch tomorrow?', bodyText: 'are we still on for noon' })
    );
    expect(result).toBeNull();
  });

  it('honours explicit user sender overrides above every heuristic', () => {
    const result = deterministicClassify(
      email({ from: 'deals@shop.example', subject: 'Limited time only: 40% off' }),
      {
        dryRunMode: true,
        autoArchiveNoise: false,
        autoLabelCritical: true,
        autoLabelOSS: true,
        requireApprovalForArchiving: true,
        alwaysPrioritizeSenders: [],
        neverArchiveSenders: [],
        senderCategoryOverrides: { 'deals@shop.example': 'IMPORTANT' },
      }
    );
    expect(result?.category).toBe('IMPORTANT');
    expect(result?.source).toBe('user_override');
    expect(result?.confidence).toBe(1);
  });

  it('is deterministic across repeated runs', () => {
    const input = email({ from: 'notifications@github.com', subject: '[acme/api] Fix tests (#12)' });
    expect(deterministicClassify(input)).toEqual(deterministicClassify(input));
  });
});

describe('deterministicClassify — OSS intelligence', () => {
  const github = (subject: string, body = '') =>
    email({ from: 'GitHub <notifications@github.com>', subject, bodyText: body, fromName: 'GitHub' });

  it('marks a failed workflow as action required with the CI label', () => {
    const result = deterministicClassify(github('[acme/api] CI failed (#7)', 'Workflow run failed on main'));
    expect(result?.category).toBe('OSS');
    expect(result?.priority).toBe(1);
    expect(result?.action_required).toBe(true);
    expect(result?.ossStatus).toBe('ACTION_REQUIRED');
    expect(result?.suggested_label).toBe('KAIRO/OSS/CI-FAILURES');
    expect(result?.repository).toBe('acme/api');
    expect(result?.pr_number).toBe(7);
  });

  it('marks a merge as progress, not action required', () => {
    const result = deterministicClassify(github('[acme/api] Fix tests (#12)', 'Merged pull request #12'));
    expect(result?.ossStatus).toBe('PROGRESS');
    expect(result?.action_required).toBe(false);
    expect(result?.priority).toBe(2);
    expect(result?.suggested_label).toBe('KAIRO/OSS/PR-MERGED');
  });

  it('marks requested changes as action required', () => {
    const result = deterministicClassify(github('[acme/api] Refactor (#15)', 'reviewer requested changes'));
    expect(result?.ossStatus).toBe('ACTION_REQUIRED');
    expect(result?.suggested_label).toBe('KAIRO/OSS/ACTION-REQUIRED');
  });

  it('groups notifications by repository and pull request', () => {
    const a = github('[acme/api] Fix tests (#12)', 'Workflow run failed');
    a.classification = deterministicClassify(a) as EmailClassification;
    const b = github('[acme/api] Fix tests (#12)', 'Approved these changes');
    b.classification = deterministicClassify(b) as EmailClassification;
    const c = github('[acme/web] Add docs (#99)', 'review requested');
    c.classification = deterministicClassify(c) as EmailClassification;

    const items = aggregateOSSContributions([a, b, c]);
    expect(items).toHaveLength(2);
    const api = items.find((i) => i.repository === 'acme/api');
    expect(api?.relatedEmails).toHaveLength(2);
  });

  it('does not leave a merged PR marked as action required by a stale CI notice', () => {
    const failure = github('[acme/api] Fix tests (#12)', 'Workflow run failed');
    failure.classification = deterministicClassify(failure) as EmailClassification;
    failure.date = new Date(Date.now() - 60_000).toISOString();

    const merged = github('[acme/api] Fix tests (#12)', 'Merged pull request #12');
    merged.classification = deterministicClassify(merged) as EmailClassification;
    merged.date = new Date().toISOString();

    const items = aggregateOSSContributions([failure, merged]);
    expect(items).toHaveLength(1);
    expect(items[0].state).toBe('merged');
    expect(items[0].ossStatus).toBe('PROGRESS');
    expect(items[0].nextRequiredAction).toBeUndefined();
  });
});

describe('detectDuplicateEmails', () => {
  it('groups repeated notifications from the same sender and subject', () => {
    const first = email({ id: 'a', from: 'notifications@github.com', subject: '[acme/api] Fix tests (#12)' });
    const second = email({ id: 'b', from: 'notifications@github.com', subject: 'Re: [acme/api] Fix tests (#12)' });
    const unrelated = email({ id: 'c', from: 'other@example.com', subject: 'Unrelated' });

    const groups = detectDuplicateEmails([first, second, unrelated]);
    expect(groups.size).toBe(1);
    expect([...groups.values()][0].map((e) => e.id)).toEqual(['a', 'b']);
  });

  it('returns an empty map when nothing is duplicated', () => {
    expect(detectDuplicateEmails([email({ id: 'a' }), email({ id: 'b', subject: 'Different' })]).size).toBe(0);
  });
});
