import { Link } from "react-router-dom";
import { Eyebrow, Section } from "./primitives";

const TOOLS = [
  {
    href: "/tools/validate-phone",
    title: "Phone number validator",
    desc: "E.164 format · line type · country · status",
  },
  {
    href: "/tools/check-email",
    title: "Email checker",
    desc: "syntax · DNS MX · disposable · role-based · free provider",
  },
  {
    href: "/tools/lookup-ip",
    title: "IP address lookup",
    desc: "country · city · ASN · ISP · private / proxy flags",
  },
] as const;

export default function FreeTools() {
  return (
    <Section id="tools" className="border-t border-line py-20 lg:py-28">
      <Eyebrow>Free tools · no signup</Eyebrow>
      <h2 className="mt-3 max-w-[40ch] text-h2 font-semibold text-fg">
        Try the validators without writing any code.
      </h2>
      <p className="mt-4 max-w-[60ch] text-body text-fg-muted">
        Each tool runs against the same demo API powering this page. Use them in
        the browser; come back when you want them in your codebase.
      </p>
      <div className="mt-10 grid gap-4 sm:grid-cols-3">
        {TOOLS.map((t) => (
          <Link
            key={t.href}
            to={t.href}
            className="group rounded-panel border border-line bg-surface-raised p-5 transition-colors hover:border-fg-faint"
          >
            <p className="font-mono text-eyebrow uppercase text-fg-faint">
              {t.href}
            </p>
            <h3 className="mt-3 text-h3 font-semibold text-fg group-hover:text-accent">
              {t.title}
            </h3>
            <p className="mt-2 text-sm text-fg-muted">{t.desc}</p>
          </Link>
        ))}
      </div>
    </Section>
  );
}
