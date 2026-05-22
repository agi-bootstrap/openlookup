import { Link } from "react-router-dom";
import { GITHUB_URL, DOCS_URL, OPENAPI_URL, MCP_DESCRIPTOR_URL, LLMS_URL } from "./content";

const COLUMNS = [
  {
    title: "Product",
    links: [
      { label: "Features", href: "#features" },
      { label: "Quickstart", href: "#quickstart" },
      { label: "Agent-native", href: "#agents" },
      { label: "Pricing", href: "#pricing" },
    ],
  },
  {
    title: "Developers",
    links: [
      { label: "Docs (llms-full.txt)", href: DOCS_URL },
      { label: "OpenAPI spec", href: OPENAPI_URL },
      { label: "MCP descriptor", href: MCP_DESCRIPTOR_URL },
      { label: "llms.txt", href: LLMS_URL },
    ],
  },
  {
    title: "Project",
    links: [
      { label: "GitHub", href: GITHUB_URL },
      { label: "MIT License", href: `${GITHUB_URL}/blob/main/LICENSE` },
    ],
  },
];

export default function Footer() {
  return (
    <footer className="bg-surface">
      <div className="mx-auto max-w-shell px-6 py-14 sm:px-8">
        <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-[1.5fr_1fr_1fr_1fr]">
          <div>
            <Link to="/" className="inline-flex items-center gap-2.5">
              <span className="h-2.5 w-2.5 bg-accent" aria-hidden />
              <span className="font-mono text-[0.95rem] font-medium text-fg">OpenLookup</span>
            </Link>
            <p className="mt-3 max-w-[30ch] text-sm text-fg-muted">
              Open-source phone, email and IP validation. Self-hostable, honest
              about its data, free.
            </p>
          </div>
          {COLUMNS.map((col) => (
            <div key={col.title}>
              <h3 className="font-mono text-eyebrow uppercase text-fg-faint">{col.title}</h3>
              <ul className="mt-4 space-y-2.5">
                {col.links.map((l) => {
                  const external = l.href.startsWith("http");
                  return (
                    <li key={l.label}>
                      <a
                        href={l.href}
                        {...(external ? { target: "_blank", rel: "noreferrer" } : {})}
                        className="text-sm text-fg-muted transition-colors hover:text-fg"
                      >
                        {l.label}
                      </a>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
        <div className="mt-12 flex flex-col gap-2 border-t border-line pt-6 text-xs text-fg-faint sm:flex-row sm:items-center sm:justify-between">
          <p className="font-mono">OpenLookup · MIT licensed · {new Date().getFullYear()}</p>
          <p>Open-source software. Not affiliated with 1Lookup.</p>
        </div>
      </div>
    </footer>
  );
}
