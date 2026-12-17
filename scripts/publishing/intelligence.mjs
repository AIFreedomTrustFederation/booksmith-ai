// BSM-10 — Native Publishing Intelligence (proposal-only).
//
// Aetherion/Runtime analysis produces suggestions. The module never mutates
// canonical source, never silently applies a suggestion, and fails closed when
// no authorized inference gateway or revocable lease is configured. Every
// proposal is bound to the source digest it was made against.
export const PROFILE = 'aift.booksmith.publishing-intelligence.v1';

export function buildIntelligenceRequest({ sourceSha256, leaseId, gateway, question, mode = 'editorial-suggestion' }) {
  if (!/^[0-9a-f]{64}$/.test(sourceSha256 || '')) throw new Error('SOURCE_DIGEST_INVALID');
  if (!leaseId) throw new Error('LEASE_REQUIRED');
  if (!gateway || !/^https:\/\//.test(gateway)) throw new Error('GATEWAY_REQUIRED');
  if (!question || typeof question !== 'string' || !question.trim()) throw new Error('QUESTION_REQUIRED');
  return {
    profile: PROFILE,
    mode: 'proposal-only',
    sourceSha256,
    leaseId,
    question: question.trim(),
    mode,
    mutationAllowed: false,
    canonicalSourceMutation: 'forbidden',
  };
}

export function validateSuggestionResponse(response, sourceSha256) {
  if (!response || !Array.isArray(response.suggestions)) throw new Error('INVALID_RESPONSE');
  for (const s of response.suggestions) {
    if (s.sourceSha256 !== sourceSha256) throw new Error('SUGGESTION_SOURCE_MISMATCH');
    if (s.mode !== 'proposal' || s.mutationAllowed !== false || s.canonicalSourceMutation !== 'forbidden') {
      throw new Error('SUGGESTION_MUST_BE_PROPOSAL_ONLY');
    }
    if (typeof s.text !== 'string' || !s.text.trim()) throw new Error('EMPTY_SUGGESTION');
  }
  return { ok: true, suggestions: response.suggestions };
}

export async function proposeSuggestions({ sourceSha256, leaseId, gateway, question, fetchImpl = globalThis.fetch }) {
  const body = buildIntelligenceRequest({ sourceSha256, leaseId, gateway, question });
  const response = await fetchImpl(gateway, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!response || response.status !== 200) throw new Error(`GATEWAY_STATUS_${response?.status ?? 'UNKNOWN'}`);
  const payload = await response.json();
  return validateSuggestionResponse(payload, sourceSha256);
}