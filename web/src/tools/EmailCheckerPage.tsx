import { useEffect, useState, type FormEvent } from "react";
import { ToolFooter } from "./ToolFooter";
import { useDarkPageTheme } from "./useDarkPageTheme";

interface EmailResult {
  deliverability_status?: string;
  provider_type?: string;
  email_type?: string;
  syntax_valid?: boolean;
  mx_records?: boolean;
  risk_level?: string;
  data_sources?: string[];
}

function parseResult(data: unknown): EmailResult {
  const d = (data ?? {}) as Record<string, any>;
  const cls = d.classification ?? {};
  const ins = d.insights ?? {};
  return {
    deliverability_status: cls.deliverability_status,
    provider_type: cls.provider_type,
    email_type: cls.email_type,
    syntax_valid: ins.quality?.syntax_valid,
    mx_records: ins.deliverability?.factors?.mx_records,
    risk_level: d.risk_assessment?.risk_level,
    data_sources: d.metadata?.data_sources,
  };
}

type Status = "idle" | "loading" | "success" | "error";

export default function EmailCheckerPage() {
  useDarkPageTheme();
  useEffect(() => {
    document.title = "Free email checker — OpenLookup";
    const meta = document.querySelector('meta[name="description"]');
    if (meta) {
      meta.setAttribute(
        "content",
        "Free email checker. Paste any email address to see if syntax is valid, MX records exist, and whether the domain is disposable, role-based, or a free provider. Open-source — runs offline if you self-host.",
      );
    }
  }, []);

  const [email, setEmail] = useState<string>("");
  const [status, setStatus] = useState<Status>("idle");
  const [result, setResult] = useState<EmailResult>({});
  const [error, setError] = useState("");

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!email.trim()) return;
    setStatus("loading");
    setError("");
    try {
      const res = await fetch("/api/v1/demo/email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim() }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        setError(
          json?.error?.message ||
            (res.status === 429
              ? "Rate limit reached — give it a moment."
              : res.status === 400
                ? "That doesn't look like a valid email."
                : "Check failed."),
        );
        setStatus("error");
        return;
      }
      setResult(parseResult(json.data));
      setStatus("success");
    } catch {
      setError("Demo endpoint unreachable. Self-host to run it live.");
      setStatus("error");
    }
  }

  return (
    <div className="min-h-screen bg-surface text-fg">
      <main className="mx-auto w-full max-w-2xl px-6 py-12 sm:px-8 sm:py-16">
        <p className="font-mono text-eyebrow uppercase text-fg-faint">
          OpenLookup · free tools
        </p>
        <h1 className="mt-3 text-display font-semibold tracking-tight text-fg">
          Free email checker
        </h1>
        <p className="mt-5 max-w-[60ch] text-body text-fg-muted">
          Paste any email address. We'll check syntax, DNS MX records,
          disposable-domain status, role-based local parts, and whether the
          domain is a free provider. No SMTP probes — so no IP-reputation games,
          no flaky catch-all heuristics.
        </p>

        <form
          onSubmit={onSubmit}
          noValidate
          className="mt-10 space-y-5 rounded-panel border border-line bg-surface-raised p-6 font-mono"
        >
          <div>
            <label
              htmlFor="email"
              className="block text-eyebrow uppercase text-fg-faint"
            >
              Email address
            </label>
            <input
              id="email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="alice@example.com"
              autoComplete="off"
              spellCheck={false}
              className="mt-2 h-11 w-full rounded-md border border-line bg-surface px-3 text-sm text-fg outline-none focus:border-fg-faint"
            />
          </div>
          <button
            type="submit"
            disabled={status === "loading" || !email.trim()}
            className="h-11 w-full rounded-md bg-accent text-sm font-medium text-accent-ink hover:brightness-110 disabled:opacity-60"
          >
            {status === "loading" ? "Checking…" : "Check"}
          </button>
        </form>

        <div className="mt-8 min-h-[6rem]" aria-live="polite">
          {status === "error" && (
            <p className="rounded-md border border-line bg-surface-raised p-4 text-sm text-danger">
              {error}
            </p>
          )}
          {status === "success" && (
            <dl className="space-y-2 rounded-panel border border-line bg-surface-raised p-6 font-mono text-sm">
              {result.deliverability_status && (
                <Row
                  label="deliverability"
                  value={result.deliverability_status}
                  accent
                />
              )}
              {typeof result.syntax_valid === "boolean" && (
                <Row
                  label="syntax"
                  value={result.syntax_valid ? "valid" : "invalid"}
                />
              )}
              {typeof result.mx_records === "boolean" && (
                <Row
                  label="MX records"
                  value={result.mx_records ? "present" : "missing"}
                />
              )}
              {result.provider_type && (
                <Row label="provider" value={result.provider_type} />
              )}
              {result.email_type && (
                <Row label="local part" value={result.email_type} />
              )}
              {result.risk_level && (
                <Row label="risk" value={result.risk_level} />
              )}
              {result.data_sources && result.data_sources.length > 0 && (
                <Row label="sources" value={result.data_sources.join(", ")} />
              )}
            </dl>
          )}
        </div>

        <ToolFooter current="/tools/check-email" />
      </main>
    </div>
  );
}

function Row({
  label,
  value,
  accent,
}: {
  label: string;
  value: string;
  accent?: boolean;
}) {
  return (
    <div className="flex items-baseline justify-between gap-5">
      <dt className="text-fg-faint">{label}</dt>
      <dd className={accent ? "text-accent" : "text-fg"}>{value}</dd>
    </div>
  );
}
