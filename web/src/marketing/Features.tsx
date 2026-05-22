import { Eyebrow, Section } from "./primitives";
import { FEATURES } from "./content";

export default function Features() {
  return (
    <Section id="features" className="border-b border-line py-20 lg:py-24">
      <div className="grid gap-12 lg:grid-cols-[0.82fr_1.18fr] lg:gap-16">
        <div>
          <Eyebrow>The suite</Eyebrow>
          <h2 className="mt-5 font-mono text-h2 font-medium leading-tight text-fg">
            Twenty endpoints.
            <br />
            One envelope.
          </h2>
          <p className="mt-4 max-w-[36ch] text-body text-fg-muted">
            Phone, email and IP are the core. Spam scoring, enrichment and
            scraping round out the set — every one returns the same predictable
            response shape.
          </p>
        </div>
        <ul className="border-t border-line">
          {FEATURES.map((f, i) => (
            <li
              key={f.name}
              className="border-b border-line py-5 transition-colors hover:bg-surface-raised/40"
            >
              <div className="flex items-baseline gap-4">
                <span className="font-mono text-sm text-accent" aria-hidden>
                  {String(i + 1).padStart(2, "0")}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                    <h3 className="text-h3 font-semibold text-fg">{f.name}</h3>
                    <code className="font-mono text-xs text-fg-faint">{f.endpoint}</code>
                  </div>
                  <p className="mt-1.5 max-w-[58ch] text-sm text-fg-muted">{f.desc}</p>
                </div>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </Section>
  );
}
