import { useRef, useState } from "react";
import { Check, Copy } from "lucide-react";
import { cn } from "@/lib/utils";

/** A terminal-style code panel with a copy button. Falls back to selecting
 *  the text when the clipboard API is unavailable (plan Pass 2). */
export default function CodeBlock({
  code,
  label,
  className,
}: {
  code: string;
  label: string;
  className?: string;
}) {
  const [copied, setCopied] = useState(false);
  const preRef = useRef<HTMLPreElement>(null);

  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      const pre = preRef.current;
      if (!pre) return;
      const range = document.createRange();
      range.selectNodeContents(pre);
      const sel = window.getSelection();
      sel?.removeAllRanges();
      sel?.addRange(range);
    }
  }

  return (
    <div className={cn("overflow-hidden rounded-panel border border-line bg-surface-raised", className)}>
      <div className="flex items-center justify-between border-b border-line px-4">
        <span className="py-2.5 font-mono text-eyebrow uppercase text-fg-faint">{label}</span>
        <button
          type="button"
          onClick={copy}
          className="-mr-2 inline-flex h-11 items-center gap-1.5 rounded px-2.5 font-mono text-xs text-fg-muted transition-colors hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          {copied ? (
            <Check className="h-3.5 w-3.5 text-accent" aria-hidden />
          ) : (
            <Copy className="h-3.5 w-3.5" aria-hidden />
          )}
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <pre ref={preRef} className="overflow-x-auto px-4 py-4 font-mono text-data leading-relaxed text-fg">
        <code>{code}</code>
      </pre>
    </div>
  );
}
