/**
 * Secret Redaction Filter (Invariansi 4 — Secret Redaction).
 *
 * Scans memory content (plain strings or JSON objects, recursively) for
 * credential patterns BEFORE anything is written to `working_context_changes`
 * or `memory_units`. Every finding is replaced with `[REDACTED]`, or the whole
 * operation is rejected when strict mode is enabled.
 *
 * Findings never carry the original secret value: only the detector type and
 * the JSON path where it was found, so they are safe to return to callers and
 * to write to audit logs.
 */

export const REDACTED = '[REDACTED]';

export type SecretType =
  | 'anthropic_api_key'
  | 'openai_api_key'
  | 'google_api_key'
  | 'aws_access_key_id'
  | 'github_token'
  | 'bearer_token'
  | 'private_key_block'
  | 'sensitive_assignment'
  | 'sensitive_field';

export interface SecretFinding {
  type: SecretType;
  /** JSON path of the value that contained the secret (`$` = root). */
  path: string;
}

export interface RedactionResult<T> {
  value: T;
  redacted: boolean;
  findings: SecretFinding[];
}

export interface RedactionOptions {
  /** When true, any finding throws `SecretDetectedError` instead of redacting. */
  strict?: boolean;
}

/** Thrown in strict mode. The message never includes the secret itself. */
export class SecretDetectedError extends Error {
  readonly code = 'SECRET_DETECTED';
  readonly findings: SecretFinding[];
  constructor(findings: SecretFinding[]) {
    const kinds = [...new Set(findings.map((f) => `${f.type}@${f.path}`))].join(', ');
    super(`Secret detected in memory content (strict mode rejects it): ${kinds}`);
    this.name = 'SecretDetectedError';
    this.findings = findings;
  }
}

interface Detector {
  type: SecretType;
  pattern: RegExp;
  /** Builds the replacement; defaults to the plain `[REDACTED]` marker. */
  replace?: (match: string, ...groups: string[]) => string;
}

// Order matters: specific vendor formats first so they win over generic rules.
const DETECTORS: Detector[] = [
  {
    type: 'private_key_block',
    pattern:
      /-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY-----[\s\S]*?(?:-----END (?:[A-Z0-9]+ )*PRIVATE KEY-----|$)/g,
  },
  { type: 'anthropic_api_key', pattern: /\bsk-ant-[A-Za-z0-9_-]{20,}/g },
  { type: 'openai_api_key', pattern: /\bsk-(?:proj-|svcacct-|admin-)?[A-Za-z0-9_-]{20,}/g },
  { type: 'google_api_key', pattern: /\bAIza[0-9A-Za-z_-]{35}\b/g },
  { type: 'aws_access_key_id', pattern: /\b(?:AKIA|ASIA|ABIA|ACCA)[0-9A-Z]{16}\b/g },
  { type: 'github_token', pattern: /\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{22,})/g },
  {
    type: 'bearer_token',
    pattern: /\b(Bearer)\s+[A-Za-z0-9\-._~+/]{16,}=*/g,
    replace: (_m, word) => `${word} ${REDACTED}`,
  },
  {
    // password=..., secret: "...", api_key = ..., aws_secret_access_key=..., token: ...
    type: 'sensitive_assignment',
    pattern:
      /\b([A-Za-z0-9_-]*(?:password|passwd|pwd|secret|token|api[_-]?key|access[_-]?key|private[_-]?key)["']?\s*[:=]\s*)(["']?)(?!\[REDACTED\])([^\s"',;}{]+)\2/gi,
    replace: (_m, prefix, quote) => `${prefix}${quote}${REDACTED}${quote}`,
  },
];

/** JSON object keys whose string values are always treated as secrets. */
const SENSITIVE_KEY =
  /(?:^|[_-])(?:password|passwd|pwd|secret|client[_-]?secret|token|access[_-]?token|refresh[_-]?token|api[_-]?key|access[_-]?key|secret[_-]?key|private[_-]?key|credentials?)$/i;

function isSensitiveKey(key: string): boolean {
  return SENSITIVE_KEY.test(key);
}

function redactString(input: string, path: string, findings: SecretFinding[]): string {
  let output = input;
  for (const detector of DETECTORS) {
    detector.pattern.lastIndex = 0;
    output = output.replace(detector.pattern, (match: string, ...rest: unknown[]) => {
      findings.push({ type: detector.type, path });
      if (!detector.replace) return REDACTED;
      const groups = rest.slice(0, -2).map((g) => (typeof g === 'string' ? g : ''));
      return detector.replace(match, ...groups);
    });
  }
  return output;
}

function childPath(parent: string, key: string): string {
  return /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(key) ? `${parent}.${key}` : `${parent}[${JSON.stringify(key)}]`;
}

function redactValue(value: unknown, path: string, findings: SecretFinding[]): unknown {
  if (typeof value === 'string') return redactString(value, path, findings);
  if (Array.isArray(value)) {
    return value.map((item, i) => redactValue(item, `${path}[${i}]`, findings));
  }
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
      const p = childPath(path, key);
      if (isSensitiveKey(key) && typeof child === 'string' && child.length > 0 && child !== REDACTED) {
        findings.push({ type: 'sensitive_field', path: p });
        out[key] = REDACTED;
      } else {
        out[key] = redactValue(child, p, findings);
      }
    }
    return out;
  }
  return value;
}

/** Strict mode is opt-in through `BRAIN_SECRET_STRICT=true` or the call option. */
export function isStrictSecretMode(options?: RedactionOptions): boolean {
  if (options?.strict !== undefined) return options.strict;
  return process.env.BRAIN_SECRET_STRICT === 'true';
}

/**
 * Redacts secrets from memory content. The result is a new value; the input
 * is never mutated. In strict mode a finding throws `SecretDetectedError`.
 */
export function redactSecrets<T>(content: T, options?: RedactionOptions): RedactionResult<T> {
  const findings: SecretFinding[] = [];
  const value = redactValue(content, '$', findings) as T;
  if (findings.length > 0 && isStrictSecretMode(options)) {
    throw new SecretDetectedError(findings);
  }
  return { value, redacted: findings.length > 0, findings };
}

/** Convenience for free text (rationale, descriptions) going to audit logs. */
export function redactText(text: string, options?: RedactionOptions): RedactionResult<string> {
  return redactSecrets(text, options);
}

/** Human-readable warnings for an operation response. Never includes values. */
export function redactionWarnings(findings: SecretFinding[], context: string): string[] {
  if (findings.length === 0) return [];
  const unique = [...new Set(findings.map((f) => `${f.type} at ${f.path}`))];
  return [`Secret redaction applied to ${context}: ${unique.join('; ')} replaced with ${REDACTED}.`];
}
