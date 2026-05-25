import { useEffect, useState } from "react";
import { Star } from "lucide-react";
import { GITHUB_URL, PROOF_FACTS } from "./content";

// Live GitHub star count, with a graceful fallback to a plain "Star" prompt
// when the repo can't be reached (plan Pass 2 — no error shown to the user).
function useGitHubStars() {
  const [stars, setStars] = useState<number | null>(null);
  useEffect(() => {
    let alive = true;
    fetch("https://api.github.com/repos/agi-bootstrap/openlookup")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (alive && d && typeof d.stargazers_count === "number") setStars(d.stargazers_count);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);
  return stars;
}

function Cell({ value, label }: { value: string; label: string }) {
  return (
    <div className="bg-surface px-6 py-6 sm:px-8">
      <span className="block font-mono text-xl text-fg">{value}</span>
      <span className="mt-1 block font-mono text-eyebrow uppercase text-fg-faint">{label}</span>
    </div>
  );
}

export default function ProofStrip() {
  const stars = useGitHubStars();
  return (
    <div className="border-b border-line">
      <div className="mx-auto grid max-w-shell grid-cols-2 gap-px bg-line sm:grid-cols-3 lg:grid-cols-5">
        <a
          href={GITHUB_URL}
          target="_blank"
          rel="noreferrer"
          className="flex items-center gap-3 bg-surface px-6 py-6 transition-colors hover:bg-surface-raised sm:px-8"
        >
          <Star className="h-4 w-4 shrink-0 text-accent" aria-hidden />
          <span>
            <span className="block font-mono text-xl text-fg">
              {stars != null ? stars.toLocaleString() : "GitHub"}
            </span>
            <span className="mt-1 block font-mono text-eyebrow uppercase text-fg-faint">
              {stars != null ? "GitHub stars" : "star the repo"}
            </span>
          </span>
        </a>
        {PROOF_FACTS.map((f) => (
          <Cell key={f.label} value={f.value} label={f.label} />
        ))}
      </div>
    </div>
  );
}
