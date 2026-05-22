export function KeyMaskedDisplay({ prefix }: { prefix: string | null }) {
  return <span className="font-mono text-sm text-gray-700">{prefix ?? "lk_…"}<span className="text-gray-400">…****</span></span>;
}
