import { ArrowUpRight } from "lucide-react";
import { Eyebrow, Section } from "./primitives";
import { MCP_TOOLS, MCP_DESCRIPTOR_URL, LLMS_URL, OPENAPI_URL } from "./content";

const DISCOVERY = [
  { label: "llms.txt", href: LLMS_URL, desc: "Curated index for LLM agents" },
  { label: "openapi.json", href: OPENAPI_URL, desc: "OpenAPI 3.1 specification" },
  { label: ".well-known/mcp.json", href: MCP_DESCRIPTOR_URL, desc: "MCP server descriptor" },
];

export default function AgentNative() {
  return (
    <Section id="agents" className="border-b border-line py-20 lg:py-24">
      <div className="grid gap-12 lg:grid-cols-2 lg:gap-16">
        <div>
          <Eyebrow>Agent-native</Eyebrow>
          <h2 className="mt-5 font-mono text-h2 font-medium leading-tight text-fg">
            Built for agents,
            <br />
            not just apps.
          </h2>
          <p className="mt-4 max-w-[44ch] text-body text-fg-muted">
            Validation is exposed as a native MCP server, so Claude, Cursor and
            other agents call it as a tool — no REST shape to learn. An agent can
            land on the host cold and the discovery surface explains itself.
          </p>
          <ul className="mt-7 divide-y divide-line overflow-hidden rounded-panel border border-line">
            {DISCOVERY.map((d) => (
              <li key={d.label}>
                <a
                  href={d.href}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center justify-between gap-4 bg-surface-raised/40 px-4 py-3 transition-colors hover:bg-surface-raised"
                >
                  <span className="min-w-0">
                    <span className="font-mono text-sm text-fg">{d.label}</span>
                    <span className="ml-3 text-xs text-fg-faint">{d.desc}</span>
                  </span>
                  <ArrowUpRight className="h-4 w-4 shrink-0 text-fg-faint" aria-hidden />
                </a>
              </li>
            ))}
          </ul>
        </div>

        <div className="overflow-hidden rounded-panel border border-line bg-surface-raised">
          <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
            <span className="font-mono text-eyebrow uppercase text-fg-faint">MCP server</span>
            <span className="font-mono text-eyebrow uppercase text-accent">8 tools</span>
          </div>
          <ul className="divide-y divide-line">
            {MCP_TOOLS.map((t) => (
              <li key={t} className="flex items-center gap-3 px-4 py-2.5">
                <span className="text-accent" aria-hidden>
                  ▸
                </span>
                <code className="font-mono text-sm text-fg">{t}</code>
                <span className="ml-auto font-mono text-xs text-fg-faint">tool</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </Section>
  );
}
