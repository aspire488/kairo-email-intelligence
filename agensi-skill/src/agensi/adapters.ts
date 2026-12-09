// Adapter contract for optional Agensi tools (email finding, verification, company enrichment).
// STATUS: pending external verification. The real Agensi tool names and schemas have NOT been
// verified, so the only implementation here reports `unavailable`. It never returns data.
// The agent runtime, not this module, decides whether a real tool exists in its tool list.

export type AdapterStatus = 'ok' | 'unavailable' | 'error';

export interface Provenance {
  tool: string;
  timestamp: string; // ISO 8601 UTC
}

export interface AdapterResult<T> {
  status: AdapterStatus;
  data?: T; // only present when status === 'ok'
  reason?: string; // present when status !== 'ok'
  provenance: Provenance;
}

export interface EmailFindInput { fullName: string; companyDomain: string }
export interface EmailVerifyInput { email: string }
export interface CompanyEnrichInput { domain: string }

// Result payloads are intentionally loose until real schemas are verified.
export type EmailFindData = { email: string };
export type EmailVerifyData = { deliverable: boolean };
export type CompanyEnrichData = Record<string, unknown>;

export interface AgensiAdapters {
  emailFind(input: EmailFindInput): Promise<AdapterResult<EmailFindData>>;
  emailVerify(input: EmailVerifyInput): Promise<AdapterResult<EmailVerifyData>>;
  companyEnrich(input: CompanyEnrichInput): Promise<AdapterResult<CompanyEnrichData>>;
}

const REASON =
  'Agensi tool schemas are pending external verification; no integration is implemented. ' +
  'Use an Agensi tool only if it appears in the agent tool list, and report its provenance.';

function unavailable<T>(tool: string): AdapterResult<T> {
  return { status: 'unavailable', reason: REASON, provenance: { tool, timestamp: new Date().toISOString() } };
}

export const unavailableAdapters: AgensiAdapters = {
  emailFind: async () => unavailable('agensi.emailFind (unverified)'),
  emailVerify: async () => unavailable('agensi.emailVerify (unverified)'),
  companyEnrich: async () => unavailable('agensi.companyEnrich (unverified)'),
};
