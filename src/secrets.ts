/** Patterns that indicate a statement carries a secret; remember refuses these. */
const SECRET_PATTERNS: RegExp[] = [
  /\bwzp_[A-Za-z0-9_]+\b/,
  /\bwzw_[A-Za-z0-9_]+\b/,
  /\bsk-[A-Za-z0-9-]{8,}\b/,
  /\bgh[pousr]_[A-Za-z0-9]{20,}\b/,
  /\bbearer\s+[A-Za-z0-9._-]+\b/i,
  /\b(api[_-]?key|password|passwd|secret)\s*[:=]\s*\S+/i,
];

/** looksLikeSecret reports whether text looks like a token, key or credential. */
export function looksLikeSecret(text: string): boolean {
  return SECRET_PATTERNS.some((re) => re.test(text));
}
