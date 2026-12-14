/**
 * Canonical JSON serialization.
 *
 * Produces a deterministic string for JSON-compatible values so that two
 * values with the same content but a different property insertion order
 * always serialize identically. Object keys are sorted recursively;
 * array element order is preserved (array order is meaningful).
 */
export function canonicalJsonStringify(value: unknown): string {
  if (value === null) return 'null';

  const type = typeof value;
  if (type === 'string' || type === 'number' || type === 'boolean') {
    return JSON.stringify(value);
  }
  if (type !== 'object') {
    // `undefined`, functions and symbols are not valid JSON values; mirror
    // JSON.stringify by serializing them as null in containers.
    return 'null';
  }

  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalJsonStringify(item)).join(',')}]`;
  }

  const record = value as Record<string, unknown>;
  const members = Object.keys(record)
    .sort()
    .filter((key) => record[key] !== undefined)
    .map((key) => `${JSON.stringify(key)}:${canonicalJsonStringify(record[key])}`);
  return `{${members.join(',')}}`;
}
