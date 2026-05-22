import { Check, Minus } from "lucide-react";
import { Eyebrow, Section } from "./primitives";
import { COMPARISON, PAID_FEED_GAPS } from "./content";

export default function WhyOpenLookup() {
  return (
    <Section id="why" className="border-b border-line py-20 lg:py-24">
      <div className="max-w-2xl">
        <Eyebrow>Why OpenLookup</Eyebrow>
        <h2 className="mt-5 font-mono text-h2 font-medium text-fg">Honest by construction.</h2>
        <p className="mt-4 text-body text-fg-muted">
          The same validation surface as a commercial API — open, self-hostable,
          and transparent about where every answer comes from.
        </p>
      </div>

      <div className="mt-10 overflow-hidden rounded-panel border border-line">
        <div className="hidden grid-cols-3 gap-6 border-b border-line bg-surface-raised/60 px-5 py-3 md:grid">
          <span className="font-mono text-eyebrow uppercase text-fg-faint">Dimension</span>
          <span className="font-mono text-eyebrow uppercase text-fg">OpenLookup</span>
          <span className="font-mono text-eyebrow uppercase text-fg-faint">Typical commercial API</span>
        </div>
        {COMPARISON.map((row) => (
          <div
            key={row.dimension}
            className="grid gap-x-6 gap-y-3 border-b border-line px-5 py-4 last:border-b-0 md:grid-cols-3 md:items-center"
          >
            <div className="font-mono text-eyebrow uppercase text-fg-faint">{row.dimension}</div>
            <div className="flex items-start gap-2 text-sm text-fg">
              <Check className="mt-0.5 h-4 w-4 shrink-0 text-accent" aria-hidden />
              <span>
                <span className="mr-1.5 font-mono text-[0.7rem] uppercase text-fg-faint md:hidden">
                  OpenLookup:
                </span>
                {row.ours}
              </span>
            </div>
            <div className="flex items-start gap-2 text-sm text-fg-muted">
              <Minus className="mt-0.5 h-4 w-4 shrink-0 text-fg-faint" aria-hidden />
              <span>
                <span className="mr-1.5 font-mono text-[0.7rem] uppercase text-fg-faint md:hidden">
                  Commercial:
                </span>
                {row.theirs}
              </span>
            </div>
          </div>
        ))}
      </div>

      {/* Honest-limits block — plan decision D6. */}
      <div className="mt-6 rounded-panel border border-line bg-surface-raised p-6 sm:p-7">
        <h3 className="font-mono text-h3 font-medium text-fg">What needs a paid feed</h3>
        <p className="mt-2 max-w-[60ch] text-sm text-fg-muted">
          OpenLookup returns <code className="font-mono text-fg">null</code> — not a
          guess — for data that depends on a commercial feed:
        </p>
        <ul className="mt-4 flex flex-wrap gap-2">
          {PAID_FEED_GAPS.map((g) => (
            <li
              key={g}
              className="rounded-full border border-line bg-surface px-3 py-1 font-mono text-xs text-fg-muted"
            >
              {g}
            </li>
          ))}
        </ul>
        <p className="mt-4 max-w-[60ch] text-sm text-fg-faint">
          The endpoint shapes are there and the contract stays stable — the data
          source is the honest gap, never a silent guess.
        </p>
      </div>
    </Section>
  );
}
