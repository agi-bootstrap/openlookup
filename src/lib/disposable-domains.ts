import disposableList from "disposable-email-domains";
import wildcardList from "disposable-email-domains/wildcard.json";

// Exact matches: the domain is in the list verbatim.
const exactSet = new Set((disposableList as string[]).map((d) => d.toLowerCase()));
// Wildcard matches: entry "mailinator.com" matches any "*.mailinator.com"
// subdomain as well as the bare apex (mirrors how disposable-email-domains
// upstream documents these entries).
const wildcardSet = new Set((wildcardList as string[]).map((d) => d.toLowerCase()));

export function isDisposableDomain(domain: string): boolean {
  const lower = domain.toLowerCase();
  if (exactSet.has(lower)) return true;
  for (const wc of wildcardSet) {
    if (lower === wc || lower.endsWith("." + wc)) return true;
  }
  return false;
}

// Exposed for canary tests — accidental package downgrades that shrink the
// shipped lists will trip the bounds in the test suite.
export function _internalSetSizes(): { exact: number; wildcard: number } {
  return { exact: exactSet.size, wildcard: wildcardSet.size };
}
