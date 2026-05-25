import { Link } from "react-router-dom";

const TOOLS = [
  { href: "/tools/validate-phone", label: "Free phone number validator" },
  { href: "/tools/check-email", label: "Free email checker" },
  { href: "/tools/lookup-ip", label: "Free IP address lookup" },
] as const;

export function ToolFooter({ current }: { current: string }) {
  const others = TOOLS.filter((t) => t.href !== current);
  return (
    <footer className="mt-16 border-t border-line pt-10">
      <section className="rounded-panel border border-line bg-surface-raised p-6">
        <p className="font-mono text-eyebrow uppercase text-fg-faint">
          Use this in your code
        </p>
        <p className="mt-3 text-body text-fg">
          Get a free API key — same endpoints, higher rate limits, MCP-ready for
          Cursor / Claude Code / Claude Desktop.
        </p>
        <Link
          to="/signup"
          className="mt-5 inline-flex h-11 items-center justify-center rounded-md bg-accent px-5 text-sm font-medium text-accent-ink hover:brightness-110"
        >
          Get a free API key
        </Link>
      </section>

      <section className="mt-10">
        <p className="font-mono text-eyebrow uppercase text-fg-faint">More free tools</p>
        <ul className="mt-4 space-y-2">
          {others.map((t) => (
            <li key={t.href}>
              <Link
                to={t.href}
                className="text-body text-fg underline decoration-line underline-offset-4 hover:text-accent hover:decoration-accent"
              >
                {t.label}
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <p className="mt-10 font-mono text-xs text-fg-faint">
        OpenLookup is the open-source MCP for phone and telecom validation.{" "}
        <Link to="/" className="underline decoration-line underline-offset-2 hover:text-fg">
          About →
        </Link>
      </p>
    </footer>
  );
}
