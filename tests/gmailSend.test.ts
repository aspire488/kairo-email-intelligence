import { afterEach, describe, expect, it, vi } from 'vitest';
import { createRawEmail, ensureKairoLabels, KAIRO_STANDARD_LABELS } from '../src/lib/gmail.ts';

const decode = (raw: string) => Buffer.from(raw, 'base64url').toString('utf8');
const base = { to: 'a@example.com', subject: 'Hello', body: 'Hi' };

describe('createRawEmail header safety', () => {
  it('rejects CR/LF in to, subject, inReplyTo and references', () => {
    expect(() => createRawEmail({ ...base, to: 'a@example.com\r\nBcc: evil@x.co' })).toThrow();
    expect(() => createRawEmail({ ...base, subject: 'x\nBcc: evil@x.co' })).toThrow();
    expect(() => createRawEmail({ ...base, inReplyTo: '<1@x>\r\nX: y' })).toThrow();
    expect(() => createRawEmail({ ...base, references: '<1@x>\nX: y' })).toThrow();
  });

  it('rejects malformed or multiple recipients', () => {
    expect(() => createRawEmail({ ...base, to: 'not-an-address' })).toThrow(/recipient/i);
    expect(() => createRawEmail({ ...base, to: 'a@example.com, b@example.com' })).toThrow();
  });

  it('accepts "Name <addr>" and encodes non-ASCII subjects (RFC 2047)', () => {
    const msg = decode(createRawEmail({ ...base, to: 'Ann <ann@example.com>', subject: 'Café ☕' }));
    expect(msg).toContain('To: Ann <ann@example.com>');
    const enc = msg.match(/Subject: =\?utf-8\?B\?([^?]+)\?=/);
    expect(enc && Buffer.from(enc[1], 'base64').toString('utf8')).toBe('Café ☕');
    expect(msg.split('\r\n\r\n')[0]).not.toMatch(/Bcc:/);
  });

  it('round-trips a UTF-8 body', () => {
    const msg = decode(createRawEmail({ ...base, body: 'héllo\nworld' }));
    const body = msg.split('\r\n\r\n')[1].replace(/\r\n/g, '');
    expect(Buffer.from(body, 'base64').toString('utf8')).toBe('héllo\r\nworld');
  });
});

describe('ensureKairoLabels partial failure', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('returns failed labels instead of swallowing them', async () => {
    const failName = KAIRO_STANDARD_LABELS[2];
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      if (!init || init.method !== 'POST') return new Response(JSON.stringify({ labels: [] }), { status: 200 });
      const name = JSON.parse(String(init.body)).name;
      if (name === failName) return new Response('quota', { status: 403 });
      return new Response(JSON.stringify({ id: 'id-' + name, name }), { status: 200 });
    }));
    const result = await ensureKairoLabels('tok');
    expect(result.failures.map((f) => f.name)).toEqual([failName]);
    expect(result.failures[0].error).toContain(failName);
    expect(Object.keys(result.labels)).toHaveLength(KAIRO_STANDARD_LABELS.length - 1);
    expect(result.labels[failName]).toBeUndefined();
  });

  it('reports no failures when all labels exist', async () => {
    const labels = KAIRO_STANDARD_LABELS.map((name) => ({ id: name, name }));
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ labels }), { status: 200 })));
    expect((await ensureKairoLabels('tok')).failures).toEqual([]);
  });
});

describe('reply threading', () => {
  const decode = (raw: string) => Buffer.from(raw.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8');
  it('adds In-Reply-To and References so replies thread for the recipient', () => {
    const text = decode(createRawEmail({ to: 'a@example.com', subject: 'Re: hi', body: 'ok', inReplyTo: '<m1@example.com>', references: '<m0@example.com> <m1@example.com>' }));
    expect(text).toContain('In-Reply-To: <m1@example.com>');
    expect(text).toContain('References: <m0@example.com> <m1@example.com>');
  });
  it('rejects header injection through the reply headers', () => {
    expect(() => createRawEmail({ to: 'a@example.com', subject: 's', body: 'b', inReplyTo: '<m1>\r\nBcc: x@evil.test' })).toThrow();
  });
});
