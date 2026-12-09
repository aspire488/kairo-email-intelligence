import type { EmailMessage } from '../types/index.ts';
import { aggregateOSSContributions } from './deterministic.ts';
import { buildMailboxProfile, isAutomatedSender } from './mailboxProfile.ts';

/**
 * Rule-based answers for Chat with KAIRO when the AI service is unavailable.
 * Every answer is computed from the user's synced, classified mail and cites the
 * message ids it used; it never invents mail or claims to be AI.
 */
export interface LocalAnswer {
  reply: string;
  referencedEmailIds: string[];
}

const MAX_ITEMS = 6;

function line(e: EmailMessage): string {
  const who = e.fromName || e.fromAddress || 'Unknown sender';
  const tag = e.classification ? `P${e.classification.priority}` : 'Unsorted';
  return `- ${tag} · ${who}: ${e.subject}`;
}

function listAnswer(intro: string, empty: string, items: EmailMessage[]): LocalAnswer {
  if (items.length === 0) return { reply: empty, referencedEmailIds: [] };
  const shown = items.slice(0, MAX_ITEMS);
  const more = items.length > shown.length ? `\n…and ${items.length - shown.length} more.` : '';
  return { reply: `${intro}\n${shown.map(line).join('\n')}${more}`, referencedEmailIds: shown.map((e) => e.id) };
}

const byPriority = (a: EmailMessage, b: EmailMessage) =>
  (a.classification?.priority ?? 9) - (b.classification?.priority ?? 9) || Number(b.internalDate) - Number(a.internalDate);

export function answerLocally(question: string, emails: EmailMessage[]): LocalAnswer {
  const q = question.toLowerCase();
  const classified = emails.filter((e) => e.classification);

  if (/\b(ci|build|workflow|pipeline|test(s)? fail|run failed|checks?)\b/.test(q)) {
    const failed = emails.filter((e) => /run failed|build failed|failing|failed:/i.test(e.subject) && /github/i.test(e.from));
    return listAnswer(`CI failures in your synced mail (${failed.length}):`, 'No CI failure notifications in your synced mail.', failed);
  }

  if (/\b(pr|prs|pull request|review|github|open source|oss|maintainer|merge)\b/.test(q)) {
    const items = aggregateOSSContributions(emails);
    if (items.length === 0) return { reply: 'No GitHub or open-source notifications in your synced mail.', referencedEmailIds: [] };
    const top = items.slice(0, MAX_ITEMS);
    const ids = top.flatMap((i) => (i.relatedEmails || []).slice(0, 1).map((e) => e.id));
    const rows = top.map((i) => `- ${i.repository}${i.prNumber ? ` #${i.prNumber}` : ''} · ${i.ossStatus.toLowerCase().replace('_', ' ')}: ${i.title}`);
    return { reply: `Open-source activity, most recent first:\n${rows.join('\n')}`, referencedEmailIds: ids };
  }

  if (/\b(reply|respond|answer|waiting on me|owe)\b/.test(q)) {
    const people = classified.filter((e) => !isAutomatedSender(e) && (e.classification!.action_required || e.isUnread) && e.classification!.priority <= 3);
    return listAnswer('Messages from people that may need your reply:', 'No messages from real people appear to be waiting on a reply.', people.sort(byPriority));
  }

  if (/\b(archive|clean|noise|unsubscribe|declutter|safe to)\b/.test(q)) {
    const noise = classified.filter((e) => e.classification!.priority >= 4 || e.classification!.category === 'NEWSLETTER');
    const answer = listAnswer(
      `These look safe to archive (${noise.length}). Nothing has been archived; use Newsletters or All mail to archive after reviewing:`,
      'Nothing in your synced mail looks like noise.',
      noise
    );
    return answer;
  }

  if (/\b(brief|briefing|summary|summarise|summarize|overview|about)\b/.test(q)) {
    const profile = buildMailboxProfile(emails);
    const urgent = classified.filter((e) => e.classification!.priority <= 1).sort(byPriority);
    const areas = profile.areas.map((a) => `${a.label} ${a.count}`).join(', ') || 'no clear areas yet';
    const urgentText = urgent.length ? `\nNeeds you first:\n${urgent.slice(0, MAX_ITEMS).map(line).join('\n')}` : '\nNothing critical or important right now.';
    return {
      reply: `Briefing from ${profile.sampleSize} synced messages. Your mail is mostly: ${areas}.${urgentText}`,
      referencedEmailIds: urgent.slice(0, MAX_ITEMS).map((e) => e.id),
    };
  }

  if (/\b(attention|important|urgent|critical|today|priority|matter)\b/.test(q)) {
    const urgent = classified.filter((e) => e.classification!.priority <= 1 || e.classification!.action_required).sort(byPriority);
    return listAnswer('What needs your attention, most important first:', 'Nothing in your synced mail is critical, important or waiting on an action.', urgent);
  }

  return {
    reply:
      'AI answers are not configured on this server, so I can only answer from KAIRO\'s rules. Try: "What needs my attention today?", "Any CI failures?", "Show my PR activity", "What needs a reply?", "What can I archive?" or "Give me a briefing".',
    referencedEmailIds: [],
  };
}

/** Compact excerpt sent to the AI route: enough context, bounded size. */
export function toChatExcerpt(e: EmailMessage) {
  return {
    id: e.id,
    threadId: e.threadId,
    from: e.from,
    subject: e.subject.slice(0, 300),
    date: e.date,
    snippet: e.snippet.slice(0, 300),
    bodyText: (e.bodyText || '').slice(0, 1500),
    classification: e.classification
      ? { category: e.classification.category, priority: e.classification.priority, action_required: e.classification.action_required }
      : undefined,
  };
}
