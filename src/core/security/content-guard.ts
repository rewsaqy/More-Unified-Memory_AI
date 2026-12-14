/**
 * Single engine boundary for memory content entering the database.
 * Every write path (stage, commit, Main Brain init, Selective Merge
 * `manual_content`) calls `guardMemoryContent` before insert, so REST, MCP,
 * UI and seed traffic all share the same Secret Redaction + size validation.
 */
import { assertMemoryPayloadSize } from './sanitizer.ts';
import {
  redactSecrets,
  redactText,
  redactionWarnings,
  type SecretFinding,
} from './secret-redactor.ts';

export interface GuardedContent<T> {
  value: T;
  findings: SecretFinding[];
  warnings: string[];
}

/** Redacts secrets (or throws in strict mode), then enforces the per-unit size limit. */
export function guardMemoryContent<T>(content: T, topicKey: string): GuardedContent<T> {
  const { value, findings } = redactSecrets(content);
  assertMemoryPayloadSize(value, topicKey);
  return { value, findings, warnings: redactionWarnings(findings, `memory '${topicKey}'`) };
}

/**
 * Redacts free text that is persisted alongside memory (rationale,
 * descriptions). Never throws: free text is always redacted, even in strict mode,
 * so that a rationale can never be the reason a secret reaches the audit trail.
 */
export function guardFreeText(text: string, label: string): { value: string; warnings: string[] } {
  const { value, findings } = redactText(text, { strict: false });
  return { value, warnings: redactionWarnings(findings, label) };
}
