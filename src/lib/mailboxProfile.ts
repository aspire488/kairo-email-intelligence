import type { EmailCategory, EmailMessage, PriorityLevel } from '../types/index.ts';

/**
 * Learns which areas of life actually show up in this user's mailbox, so the app
 * only offers views that fit them (no "Open source" tab for someone with no GitHub mail).
 * Pure and portable: used by the web app and the agent skill.
 */
export type FocusAreaId = 'OSS' | 'ACADEMIC' | 'CAREER' | 'PERSONAL' | 'FINANCIAL' | 'NEWSLETTER' | 'PROMOTION';

export interface FocusArea {
  id: FocusAreaId;
  label: string;
  count: number;
  unread: number;
  needsAction: number;
  /** Relative importance in this mailbox; higher sorts first. */
  score: number;
}

export interface ImportantSender {
  address: string;
  name: string;
  count: number;
  score: number;
}

export interface MailboxProfile {
  sampleSize: number;
  /** Areas present enough in this mailbox to earn a place in navigation, most important first. */
  areas: FocusArea[];
  /** Areas present but too small to show by default. */
  minor: FocusArea[];
  importantSenders: ImportantSender[];
}

export const FOCUS_AREA_LABELS: Record<FocusAreaId, string> = {
  OSS: 'Open source',
  ACADEMIC: 'School',
  CAREER: 'Career',
  PERSONAL: 'Personal',
  FINANCIAL: 'Money and bills',
  NEWSLETTER: 'Newsletters',
  PROMOTION: 'Promotions',
};

const AREA_IDS = new Set<EmailCategory>(Object.keys(FOCUS_AREA_LABELS) as FocusAreaId[]);
const PRIORITY_WEIGHT: Record<PriorityLevel, number> = { 0: 3, 1: 2, 2: 1.5, 3: 1, 4: 0.25, 5: 0 };

function weight(email: EmailMessage): number {
  const c = email.classification;
  if (!c) return 0;
  return PRIORITY_WEIGHT[c.priority] + (c.action_required ? 1.5 : 0) + (email.isUnread ? 0.5 : 0) + (email.isStarred ? 1 : 0);
}

const AUTOMATED_ADDRESS = /(^|[._+-])(no-?reply|do-?not-?reply|notifications?|mailer-daemon|alerts?|updates?|news(letter)?|digest|hello|info|marketing|team)@/i;
const NON_PERSON_CATEGORIES = new Set<EmailCategory>(['NEWSLETTER', 'PROMOTION', 'OSS', 'SUSPICIOUS']);

/** True for mail sent by a system, list or brand rather than a person you could reply to. */
export function isAutomatedSender(email: EmailMessage): boolean {
  const h = email.headers || {};
  return Boolean(
    AUTOMATED_ADDRESS.test(email.fromAddress || '') ||
      h['list-unsubscribe'] || h['list-id'] || /^(bulk|list)$/i.test(h['precedence'] || '') ||
      (h['auto-submitted'] && !/^no$/i.test(h['auto-submitted'])) ||
      (email.classification && NON_PERSON_CATEGORIES.has(email.classification.category))
  );
}

export function buildMailboxProfile(emails: EmailMessage[], opts: { minShare?: number; minCount?: number } = {}): MailboxProfile {
  const classified = emails.filter((e) => e.classification);
  const minCount = opts.minCount ?? 2;
  const threshold = Math.max(minCount, Math.ceil(classified.length * (opts.minShare ?? 0.03)));

  const byArea = new Map<FocusAreaId, FocusArea>();
  const bySender = new Map<string, ImportantSender>();

  for (const email of classified) {
    const c = email.classification!;
    const w = weight(email);
    if (AREA_IDS.has(c.category)) {
      const id = c.category as FocusAreaId;
      const area = byArea.get(id) ?? { id, label: FOCUS_AREA_LABELS[id], count: 0, unread: 0, needsAction: 0, score: 0 };
      area.count += 1;
      area.unread += email.isUnread ? 1 : 0;
      area.needsAction += c.action_required ? 1 : 0;
      area.score += w;
      byArea.set(id, area);
    }
    // People who matter: real people, not lists, brands or robots.
    const address = (email.fromAddress || '').toLowerCase();
    if (address && c.priority <= 3 && !isAutomatedSender(email)) {
      const s = bySender.get(address) ?? { address, name: email.fromName || address, count: 0, score: 0 };
      s.count += 1;
      s.score += w;
      bySender.set(address, s);
    }
  }

  const round = (a: FocusArea): FocusArea => ({ ...a, score: Math.round(a.score * 10) / 10 });
  const all = [...byArea.values()].map(round).sort((a, b) => b.score - a.score || b.count - a.count);
  return {
    sampleSize: classified.length,
    areas: all.filter((a) => a.count >= threshold || a.needsAction > 0),
    minor: all.filter((a) => !(a.count >= threshold || a.needsAction > 0)),
    importantSenders: [...bySender.values()]
      .sort((a, b) => b.score - a.score || b.count - a.count)
      .slice(0, 5)
      .map((s) => ({ ...s, score: Math.round(s.score * 10) / 10 })),
  };
}
