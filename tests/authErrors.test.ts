import { describe, expect, it } from 'vitest';
import { describeAuthError } from '../src/lib/auth.ts';

describe('describeAuthError', () => {
  it('explains disabled Authentication and disabled Google provider', () => {
    for (const code of ['auth/configuration-not-found', 'auth/operation-not-allowed']) {
      const message = describeAuthError({ code });
      expect(message).toMatch(/Firebase console/i);
      expect(message).toMatch(/Authentication/);
    }
  });

  it('names the console setting for an unauthorized domain', () => {
    expect(describeAuthError({ code: 'auth/unauthorized-domain' })).toMatch(/Authorized domains/);
  });

  it('covers popup blockers, cancellation, and offline use', () => {
    expect(describeAuthError({ code: 'auth/popup-blocked' })).toMatch(/pop-up/i);
    expect(describeAuthError({ code: 'auth/popup-closed-by-user' })).toMatch(/cancelled/i);
    expect(describeAuthError({ code: 'auth/network-request-failed' })).toMatch(/connection/i);
  });

  it('never echoes raw error detail or credentials', () => {
    const leaky = { code: 'auth/unknown-thing', message: 'Bearer ya29.secret-token for joel@example.com' };
    const message = describeAuthError(leaky);
    expect(message).not.toMatch(/ya29|Bearer|joel@example\.com/);
    expect(message).toBe('Sign-in failed. Please try again.');
  });

  it('handles non-error input', () => {
    expect(describeAuthError(undefined)).toBe('Sign-in failed. Please try again.');
    expect(describeAuthError(null)).toBe('Sign-in failed. Please try again.');
    expect(describeAuthError('boom')).toBe('Sign-in failed. Please try again.');
  });
});
