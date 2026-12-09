import { describe, expect, it } from 'vitest';
import { parseGmailMessage } from '../src/lib/gmail.ts';

function base64url(text: string): string {
  return Buffer.from(text, 'utf8').toString('base64url');
}

describe('parseGmailMessage', () => {
  it('parses headers, sender identity and plain-text body', () => {
    const parsed = parseGmailMessage({
      id: 'msg1',
      threadId: 'th1',
      labelIds: ['INBOX', 'UNREAD', 'STARRED'],
      snippet: 'The deployment is ready',
      internalDate: '1700000000000',
      payload: {
        mimeType: 'text/plain',
        headers: [
          { name: 'From', value: 'Jane Doe <jane@example.com>' },
          { name: 'To', value: 'me@example.com' },
          { name: 'Subject', value: 'Deployment ready' },
          { name: 'Date', value: 'Tue, 14 Nov 2023 10:00:00 +0000' },
        ],
        body: { data: base64url('The deployment is ready for review.') },
      },
    });

    expect(parsed.fromName).toBe('Jane Doe');
    expect(parsed.fromAddress).toBe('jane@example.com');
    expect(parsed.subject).toBe('Deployment ready');
    expect(parsed.bodyText).toContain('deployment is ready for review');
    expect(parsed.isUnread).toBe(true);
    expect(parsed.isStarred).toBe(true);
  });

  it('decodes UTF-8 bodies without mojibake', () => {
    const parsed = parseGmailMessage({
      id: 'msg2',
      threadId: 'th2',
      labelIds: [],
      snippet: '',
      internalDate: '1700000000000',
      payload: {
        mimeType: 'text/plain',
        headers: [{ name: 'From', value: 'accent@example.com' }],
        body: { data: base64url('Café — naïve façade ✅') },
      },
    });
    expect(parsed.bodyText).toBe('Café — naïve façade ✅');
  });

  it('separates HTML parts from text parts', () => {
    const parsed = parseGmailMessage({
      id: 'msg3',
      threadId: 'th3',
      labelIds: [],
      internalDate: '1700000000000',
      payload: {
        mimeType: 'multipart/alternative',
        headers: [{ name: 'From', value: 'a@b.com' }],
        parts: [
          { mimeType: 'text/plain', body: { data: base64url('plain version') } },
          { mimeType: 'text/html', body: { data: base64url('<p>html version</p>') } },
        ],
      },
    });
    expect(parsed.bodyText).toContain('plain version');
    expect(parsed.bodyHtml).toContain('<p>html version</p>');
  });

  it('detects attachments', () => {
    const parsed = parseGmailMessage({
      id: 'msg4',
      threadId: 'th4',
      labelIds: [],
      internalDate: '1700000000000',
      payload: {
        mimeType: 'multipart/mixed',
        headers: [{ name: 'From', value: 'a@b.com' }],
        parts: [{ filename: 'invoice.pdf', mimeType: 'application/pdf', body: { attachmentId: 'x' } }],
      },
    });
    expect(parsed.hasAttachments).toBe(true);
  });

  it('survives malformed and incomplete messages', () => {
    const parsed = parseGmailMessage({ id: 'msg5', threadId: 'th5' });
    expect(parsed.subject).toBe('(No Subject)');
    expect(parsed.fromAddress).toBe('');
    expect(parsed.bodyText).toBe('');
    expect(parsed.hasAttachments).toBe(false);
  });

  it('falls back to the address when no display name is present', () => {
    const parsed = parseGmailMessage({
      id: 'msg6',
      threadId: 'th6',
      payload: { headers: [{ name: 'From', value: 'plain@example.com' }] },
    });
    expect(parsed.fromName).toBe('plain@example.com');
    expect(parsed.fromAddress).toBe('plain@example.com');
  });
});
