import { Eyebrow, Section } from "./primitives";
import CodeBlock from "./CodeBlock";
import { QUICKSTART_CURL, QUICKSTART_RESPONSE } from "./content";

export default function Quickstart() {
  return (
    <Section id="quickstart" className="border-b border-line py-20 lg:py-24">
      <div className="grid gap-12 lg:grid-cols-[0.8fr_1.2fr] lg:gap-16">
        <div>
          <Eyebrow>Quickstart</Eyebrow>
          <h2 className="mt-5 font-mono text-h2 font-medium text-fg">Live in one curl.</h2>
          <p className="mt-4 max-w-[40ch] text-body text-fg-muted">
            Send a bearer token, POST a payload, read a predictable envelope.
            Every response names the exact data sources behind its answer.
          </p>
        </div>
        <div className="space-y-4">
          <CodeBlock label="request" code={QUICKSTART_CURL} />
          <CodeBlock label="response · 200 ok" code={QUICKSTART_RESPONSE} />
        </div>
      </div>
    </Section>
  );
}
