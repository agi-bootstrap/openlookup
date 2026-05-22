import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { DEMO_TABS, type DemoTabId } from "./content";

type Status = "idle" | "loading" | "success" | "error";
type Row = { label: string; value: string; accent?: boolean };

// Request body field name per validator (matches the real API contract).
const BODY_KEY: Record<DemoTabId, string> = {
  phone: "phone_number",
  email: "email",
  ip: "ip",
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Pull the headline facts from the standard response envelope, per validator.
// `classification` is flat key/values; `insights` is nested objects.
function resultRows(data: unknown, tab: DemoTabId): Row[] {
  const d = (data ?? {}) as Record<string, any>;
  const cls = d.classification ?? {};
  const ins = d.insights ?? {};
  const rows: Row[] = [];

  if (tab === "phone") {
    if (cls.line_type) rows.push({ label: "line type", value: String(cls.line_type) });
    const country = ins.location?.country ?? ins.raw_api_fields?.country;
    if (country) rows.push({ label: "country", value: String(country) });
    if (cls.number_status) rows.push({ label: "number status", value: String(cls.number_status) });
  } else if (tab === "email") {
    if (cls.deliverability_status)
      rows.push({ label: "deliverability", value: String(cls.deliverability_status) });
    if (cls.provider_type) rows.push({ label: "provider", value: String(cls.provider_type) });
    const score = ins.deliverability?.score ?? ins.quality?.score;
    if (score != null) rows.push({ label: "quality", value: `${score}/100` });
  } else {
    const cc = ins.location?.country_code ?? ins.location?.country;
    if (cc && cc !== "ZZ") rows.push({ label: "country", value: String(cc) });
    if (cls.connection_type) rows.push({ label: "connection", value: String(cls.connection_type) });
    if (cls.anonymity_level) rows.push({ label: "anonymity", value: String(cls.anonymity_level) });
  }

  const risk = d.risk_assessment?.risk_level;
  if (risk) rows.push({ label: "risk", value: String(risk), accent: true });
  const sources = d.metadata?.data_sources;
  if (Array.isArray(sources) && sources.length)
    rows.push({ label: "data sources", value: sources.join(", ") });
  const ms = d.request?.processing_time_ms;
  if (typeof ms === "number") rows.push({ label: "latency", value: `${ms} ms` });
  return rows;
}

export default function DemoWidget() {
  const [tab, setTab] = useState<DemoTabId>("phone");
  const [value, setValue] = useState<string>(DEMO_TABS[0].example);
  const [status, setStatus] = useState<Status>("idle");
  const [rows, setRows] = useState<Row[]>([]);
  const [error, setError] = useState("");
  const reqId = useRef(0);

  const activeTab = DEMO_TABS.find((t) => t.id === tab)!;

  async function run(input: string, auto: boolean) {
    const id = ++reqId.current;
    setStatus("loading");
    setError("");
    const started = performance.now();
    try {
      const res = await fetch(`/api/v1/demo/${tab}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ [BODY_KEY[tab]]: input }),
      });
      const json = await res.json().catch(() => null);
      // Hold a ~340ms floor so a cache hit still reads as "it worked".
      const elapsed = performance.now() - started;
      if (elapsed < 340) await sleep(340 - elapsed);
      if (id !== reqId.current) return; // superseded by a newer request

      if (!res.ok || !json?.success) {
        setError(
          json?.error?.message ||
            (res.status === 429
              ? "Rate limit reached — give it a moment."
              : res.status === 400
                ? `That doesn't look like a valid ${tab === "ip" ? "IP address" : tab}.`
                : "Validation failed."),
        );
        setStatus("error");
        return;
      }
      setRows(resultRows(json.data, tab));
      setStatus("success");
    } catch {
      if (id !== reqId.current) return;
      // A missing backend on auto-run reads as idle, not broken.
      if (auto) {
        setStatus("idle");
      } else {
        setError("Demo endpoint unreachable. Self-host to run it live.");
        setStatus("error");
      }
    }
  }

  // Auto-run on mount and on tab change so the widget always shows a real
  // response for the active validator.
  useEffect(() => {
    const ex = DEMO_TABS.find((t) => t.id === tab)!.example;
    setValue(ex);
    run(ex, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);

  return (
    <div className="overflow-hidden rounded-panel border border-line bg-surface-raised font-mono shadow-panel">
      <div className="flex items-center justify-between border-b border-line pl-1.5 pr-3">
        <div className="flex">
          {DEMO_TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              aria-pressed={t.id === tab}
              onClick={() => setTab(t.id)}
              className={cn(
                "relative px-4 py-3 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
                t.id === tab ? "text-fg" : "text-fg-faint hover:text-fg-muted",
              )}
            >
              {t.label}
              {t.id === tab && (
                <span className="absolute inset-x-2 -bottom-px h-0.5 bg-accent" aria-hidden />
              )}
            </button>
          ))}
        </div>
        <span className="flex items-center gap-1.5 text-eyebrow uppercase text-fg-faint">
          <span className="h-1.5 w-1.5 rounded-full bg-accent" aria-hidden />
          live
        </span>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (value.trim()) run(value.trim(), false);
        }}
        className="p-4"
      >
        <label htmlFor="demo-input" className="text-eyebrow uppercase text-fg-faint">
          {tab === "ip" ? "IP address" : tab === "email" ? "email address" : "phone number"}
        </label>
        <div className="mt-2 flex items-center gap-2 rounded-md border border-line bg-surface px-3 transition-colors focus-within:border-fg-faint">
          <span className="select-none text-accent" aria-hidden>
            ›
          </span>
          <input
            id="demo-input"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder={activeTab.placeholder}
            spellCheck={false}
            autoComplete="off"
            aria-describedby={status === "error" ? "demo-error" : undefined}
            className="h-11 w-full bg-transparent text-sm text-fg outline-none placeholder:text-fg-faint"
          />
        </div>
        <button
          type="submit"
          disabled={status === "loading" || !value.trim()}
          className="mt-3 inline-flex h-11 w-full items-center justify-center rounded-md bg-accent text-sm font-medium text-accent-ink transition-[filter] hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface-raised disabled:opacity-60"
        >
          {status === "loading" ? "Validating…" : "Validate"}
        </button>
      </form>

      <div
        className="min-h-[9.5rem] border-t border-line bg-surface/50 px-4 py-4 text-sm"
        aria-live="polite"
      >
        {status === "idle" && (
          <p className="text-fg-faint">
            <span className="text-accent">//</span> press Validate to call the live API
          </p>
        )}
        {status === "loading" && (
          <p className="text-fg-muted">
            validating<span className="animate-caret">_</span>
          </p>
        )}
        {status === "error" && (
          <p id="demo-error" className="text-danger">
            {error}
          </p>
        )}
        {status === "success" && (
          <dl className="animate-reveal space-y-1.5">
            {rows.map((r) => (
              <div key={r.label} className="flex items-baseline justify-between gap-5">
                <dt className="text-fg-faint">{r.label}</dt>
                <dd className={cn("text-right", r.accent ? "text-accent" : "text-fg")}>
                  {r.accent && (
                    <span className="mr-1.5" aria-hidden>
                      ●
                    </span>
                  )}
                  {r.value}
                </dd>
              </div>
            ))}
          </dl>
        )}
      </div>
    </div>
  );
}
