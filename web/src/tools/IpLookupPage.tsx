import { useEffect, useState, type FormEvent } from "react";
import { ToolFooter } from "./ToolFooter";
import { useDarkPageTheme } from "./useDarkPageTheme";

interface IpResult {
  country?: string;
  country_code?: string;
  city?: string;
  region?: string;
  asn?: number | null;
  isp?: string | null;
  org?: string | null;
  service_type?: string;
  connection_type?: string;
  anonymity_level?: string;
  risk_level?: string;
  data_sources?: string[];
}

function parseResult(data: unknown): IpResult {
  const d = (data ?? {}) as Record<string, any>;
  const cls = d.classification ?? {};
  const ins = d.insights ?? {};
  const loc = ins.location ?? {};
  const net = ins.network ?? {};
  return {
    country: loc.country,
    country_code: loc.country_code,
    city: loc.city,
    region: loc.region,
    asn: net.asn,
    isp: net.isp,
    org: net.org,
    service_type: cls.service_type,
    connection_type: cls.connection_type,
    anonymity_level: cls.anonymity_level,
    risk_level: d.risk_assessment?.risk_level,
    data_sources: d.metadata?.data_sources,
  };
}

type Status = "idle" | "loading" | "success" | "error";

export default function IpLookupPage() {
  useDarkPageTheme();
  useEffect(() => {
    document.title = "Free IP address lookup — OpenLookup";
    const meta = document.querySelector('meta[name="description"]');
    if (meta) {
      meta.setAttribute(
        "content",
        "Free IP address lookup. Paste any IP (v4 or v6) to see its country, city, ASN, ISP, and whether it's a private network or anonymizer. Backed by MaxMind GeoLite2.",
      );
    }
  }, []);

  const [ip, setIp] = useState<string>("");
  const [status, setStatus] = useState<Status>("idle");
  const [result, setResult] = useState<IpResult>({});
  const [error, setError] = useState("");

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!ip.trim()) return;
    setStatus("loading");
    setError("");
    try {
      const res = await fetch("/api/v1/demo/ip", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ip: ip.trim() }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        setError(
          json?.error?.message ||
            (res.status === 429
              ? "Rate limit reached — give it a moment."
              : res.status === 400
                ? "That doesn't look like a valid IP address."
                : "Lookup failed."),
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
          Free IP address lookup
        </h1>
        <p className="mt-5 max-w-[60ch] text-body text-fg-muted">
          Paste any IP address (v4 or v6). We'll return the country, city, ASN,
          ISP, and whether it's a private-network address or an anonymizing
          service. Backed by MaxMind GeoLite2 — the same dataset most
          fraud-detection products start with.
        </p>

        <form
          onSubmit={onSubmit}
          noValidate
          className="mt-10 space-y-5 rounded-panel border border-line bg-surface-raised p-6 font-mono"
        >
          <div>
            <label
              htmlFor="ip"
              className="block text-eyebrow uppercase text-fg-faint"
            >
              IP address
            </label>
            <input
              id="ip"
              type="text"
              value={ip}
              onChange={(e) => setIp(e.target.value)}
              placeholder="8.8.8.8 or 2001:4860:4860::8888"
              autoComplete="off"
              spellCheck={false}
              className="mt-2 h-11 w-full rounded-md border border-line bg-surface px-3 text-sm text-fg outline-none focus:border-fg-faint"
            />
          </div>
          <button
            type="submit"
            disabled={status === "loading" || !ip.trim()}
            className="h-11 w-full rounded-md bg-accent text-sm font-medium text-accent-ink hover:brightness-110 disabled:opacity-60"
          >
            {status === "loading" ? "Looking up…" : "Lookup"}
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
              {result.country && (
                <Row
                  label="country"
                  value={
                    result.country_code
                      ? `${result.country} (${result.country_code})`
                      : result.country
                  }
                  accent
                />
              )}
              {result.city && (
                <Row
                  label="city"
                  value={result.region ? `${result.city}, ${result.region}` : result.city}
                />
              )}
              {result.asn != null && (
                <Row label="ASN" value={`AS${result.asn}`} />
              )}
              {result.isp && <Row label="ISP" value={result.isp} />}
              {result.service_type && (
                <Row label="service" value={result.service_type} />
              )}
              {result.connection_type && (
                <Row label="connection" value={result.connection_type} />
              )}
              {result.anonymity_level &&
                result.anonymity_level !== "NONE" && (
                  <Row label="anonymity" value={result.anonymity_level} />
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

        <ToolFooter current="/tools/lookup-ip" />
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
