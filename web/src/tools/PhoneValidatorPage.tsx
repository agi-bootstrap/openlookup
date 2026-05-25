import { useEffect, useState, type FormEvent } from "react";
import { ToolFooter } from "./ToolFooter";
import { useDarkPageTheme } from "./useDarkPageTheme";

const COUNTRIES = [
  { code: "US", dial: "+1", name: "United States (+1)" },
  { code: "CA", dial: "+1", name: "Canada (+1)" },
  { code: "GB", dial: "+44", name: "United Kingdom (+44)" },
  { code: "AU", dial: "+61", name: "Australia (+61)" },
  { code: "DE", dial: "+49", name: "Germany (+49)" },
  { code: "FR", dial: "+33", name: "France (+33)" },
  { code: "IN", dial: "+91", name: "India (+91)" },
  { code: "BR", dial: "+55", name: "Brazil (+55)" },
  { code: "JP", dial: "+81", name: "Japan (+81)" },
  { code: "MX", dial: "+52", name: "Mexico (+52)" },
  { code: "ES", dial: "+34", name: "Spain (+34)" },
  { code: "IT", dial: "+39", name: "Italy (+39)" },
  { code: "NL", dial: "+31", name: "Netherlands (+31)" },
  { code: "SE", dial: "+46", name: "Sweden (+46)" },
  { code: "OTHER", dial: "", name: "Other (E.164, include +)" },
] as const;

function buildE164(input: string, dial: string): string {
  const cleaned = input.trim().replace(/[\s()\-.]/g, "");
  if (cleaned.startsWith("+")) return cleaned;
  if (!dial) return cleaned;
  return `${dial}${cleaned.replace(/^0+/, "")}`;
}

interface PhoneResult {
  e164?: string;
  line_type?: string;
  country?: string;
  number_status?: string;
  risk_level?: string;
  data_sources?: string[];
}

function parseResult(data: unknown): PhoneResult {
  const d = (data ?? {}) as Record<string, any>;
  const cls = d.classification ?? {};
  const ins = d.insights ?? {};
  return {
    e164: ins.e164 ?? ins.raw_api_fields?.e164,
    line_type: cls.line_type,
    country: ins.location?.country ?? ins.raw_api_fields?.country,
    number_status: cls.number_status,
    risk_level: d.risk_assessment?.risk_level,
    data_sources: d.metadata?.data_sources,
  };
}

type Status = "idle" | "loading" | "success" | "error";

export default function PhoneValidatorPage() {
  useDarkPageTheme();
  useEffect(() => {
    document.title = "Free phone number validator — OpenLookup";
    const meta = document.querySelector('meta[name="description"]');
    if (meta) {
      meta.setAttribute(
        "content",
        "Free phone number validator. Paste any number to see its E.164 form, line type (mobile / landline / VoIP), country, and number status. Powered by libphonenumber — the same library Twilio, WhatsApp, and Google Voice use.",
      );
    }
  }, []);

  const [country, setCountry] = useState<string>("US");
  const [phone, setPhone] = useState<string>("");
  const [status, setStatus] = useState<Status>("idle");
  const [result, setResult] = useState<PhoneResult>({});
  const [error, setError] = useState("");

  const selected = COUNTRIES.find((c) => c.code === country) ?? COUNTRIES[0];

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!phone.trim()) return;
    setStatus("loading");
    setError("");
    const phoneE164 = buildE164(phone, selected.dial);
    try {
      const res = await fetch("/api/v1/demo/phone", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone_number: phoneE164 }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        setError(
          json?.error?.message ||
            (res.status === 429
              ? "Rate limit reached — give it a moment."
              : res.status === 400
                ? "That doesn't look like a valid phone number."
                : "Validation failed."),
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
          Free phone number validator
        </h1>
        <p className="mt-5 max-w-[60ch] text-body text-fg-muted">
          Paste any phone number. We'll return its E.164 form, line type
          (mobile / landline / VoIP / toll-free), country, and a number-status
          read. Backed by Google's{" "}
          <code className="font-mono text-fg">libphonenumber</code> — the same
          library Twilio, WhatsApp, and Google Voice use.
        </p>

        <form
          onSubmit={onSubmit}
          className="mt-10 space-y-5 rounded-panel border border-line bg-surface-raised p-6 font-mono"
        >
          <div>
            <label
              htmlFor="country"
              className="block text-eyebrow uppercase text-fg-faint"
            >
              Country
            </label>
            <select
              id="country"
              value={country}
              onChange={(e) => setCountry(e.target.value)}
              className="mt-2 h-11 w-full rounded-md border border-line bg-surface px-3 text-sm text-fg outline-none focus:border-fg-faint"
            >
              {COUNTRIES.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label
              htmlFor="phone"
              className="block text-eyebrow uppercase text-fg-faint"
            >
              Phone number
            </label>
            <input
              id="phone"
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder={
                selected.code === "OTHER" ? "+44 20 7946 0958" : "415 555 2671"
              }
              autoComplete="off"
              spellCheck={false}
              className="mt-2 h-11 w-full rounded-md border border-line bg-surface px-3 text-sm text-fg outline-none focus:border-fg-faint"
            />
          </div>
          <button
            type="submit"
            disabled={status === "loading" || !phone.trim()}
            className="h-11 w-full rounded-md bg-accent text-sm font-medium text-accent-ink hover:brightness-110 disabled:opacity-60"
          >
            {status === "loading" ? "Validating…" : "Validate"}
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
              {result.e164 && <Row label="E.164" value={result.e164} accent />}
              {result.line_type && <Row label="line type" value={result.line_type} />}
              {result.country && <Row label="country" value={result.country} />}
              {result.number_status && (
                <Row label="number status" value={result.number_status} />
              )}
              {result.risk_level && <Row label="risk" value={result.risk_level} />}
              {result.data_sources && result.data_sources.length > 0 && (
                <Row label="sources" value={result.data_sources.join(", ")} />
              )}
            </dl>
          )}
        </div>

        <ToolFooter current="/tools/validate-phone" />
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
