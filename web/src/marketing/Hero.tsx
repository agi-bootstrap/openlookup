import { Github } from "lucide-react";
import { Action, Eyebrow, Section } from "./primitives";
import { GITHUB_URL } from "./content";
import DemoWidget from "./DemoWidget";

export default function Hero() {
  return (
    <div className="relative isolate overflow-hidden border-b border-line">
      <div className="ol-grid-texture pointer-events-none absolute inset-0 -z-10" aria-hidden />
      <Section className="grid items-center gap-12 py-20 lg:grid-cols-[1.04fr_0.96fr] lg:gap-16 lg:py-28">
        <div>
          <Eyebrow className="animate-rise">Open source · MIT licensed</Eyebrow>
          <h1 className="mt-6 text-display font-semibold tracking-tight text-fg animate-rise [animation-delay:60ms]">
            One open API for{" "}
            <span className="font-mono text-[0.84em] tracking-tight">phone</span>,{" "}
            <span className="font-mono text-[0.84em] tracking-tight">email</span>, and{" "}
            <span className="font-mono text-[0.84em] tracking-tight">IP</span> validation.
          </h1>
          <p className="mt-6 max-w-[46ch] text-body text-fg-muted animate-rise [animation-delay:120ms]">
            Open-source, self-hostable, and honest about its data. Twenty endpoints —
            and every response declares the sources behind its answer. No paywall.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-3 animate-rise [animation-delay:180ms]">
            <Action to="/signup">Get started</Action>
            <Action href={GITHUB_URL} variant="ghost">
              <Github className="h-4 w-4" aria-hidden />
              View on GitHub
            </Action>
          </div>
          <p className="mt-6 font-mono text-xs text-fg-faint animate-rise [animation-delay:240ms]">
            MIT licensed · runs as one binary · no credit card
          </p>
        </div>
        <div className="animate-rise [animation-delay:140ms]">
          <DemoWidget />
        </div>
      </Section>
    </div>
  );
}
