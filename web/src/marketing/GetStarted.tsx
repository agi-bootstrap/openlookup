import { Github } from "lucide-react";
import { Action, Eyebrow, Section } from "./primitives";
import CodeBlock from "./CodeBlock";
import { GITHUB_URL, INSTALL_STEPS } from "./content";

export default function GetStarted() {
  return (
    <Section id="pricing" className="border-b border-line py-20 lg:py-28">
      <div className="grid gap-12 lg:grid-cols-2 lg:items-center lg:gap-16">
        <div>
          <Eyebrow>Pricing</Eyebrow>
          <h2 className="mt-5 font-mono text-h2 font-medium leading-tight text-fg">
            It's free.
            <br />
            Self-host it.
          </h2>
          <p className="mt-4 max-w-[40ch] text-body text-fg-muted">
            No paywall, no per-call billing, no seat count. Clone it, run it, own
            the data. One binary and a SQLite file is the whole deployment.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-3">
            <Action to="/signup">Get started</Action>
            <Action href={GITHUB_URL} variant="ghost">
              <Github className="h-4 w-4" aria-hidden />
              View on GitHub
            </Action>
          </div>
        </div>
        <CodeBlock label="four lines to live" code={INSTALL_STEPS.join("\n")} />
      </div>
    </Section>
  );
}
