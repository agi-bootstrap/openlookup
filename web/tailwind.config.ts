import type { Config } from "tailwindcss";

const ch = (v: string) => `rgb(var(${v}) / <alpha-value>)`;

export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        // Dark-technical surface scale (D7). CSS variables defined in index.css
        // as RGB channels so /opacity modifiers resolve.
        surface: {
          DEFAULT: ch("--surface-base"),
          raised: ch("--surface-raised"),
          overlay: ch("--surface-overlay"),
        },
        line: ch("--line"),
        fg: {
          DEFAULT: ch("--fg"),
          muted: ch("--fg-muted"),
          faint: ch("--fg-faint"),
        },
        accent: {
          DEFAULT: ch("--accent"),
          ink: ch("--accent-ink"),
        },
        danger: ch("--danger"),
      },
      fontFamily: {
        sans: ["'Geist Variable'", "ui-sans-serif", "system-ui", "sans-serif"],
        mono: ["'Geist Mono Variable'", "ui-monospace", "SFMono-Regular", "monospace"],
      },
      fontSize: {
        eyebrow: ["0.78rem", { lineHeight: "1", letterSpacing: "0.085em" }],
        display: ["clamp(2.125rem, 1.35rem + 3.1vw, 3.6rem)", { lineHeight: "1.07", letterSpacing: "-0.025em" }],
        h2: ["clamp(1.6rem, 1.2rem + 1.5vw, 2rem)", { lineHeight: "1.15", letterSpacing: "-0.01em" }],
        h3: ["1.25rem", { lineHeight: "1.3", letterSpacing: "-0.005em" }],
        body: ["1.0625rem", { lineHeight: "1.62" }],
        data: ["0.875rem", { lineHeight: "1.55" }],
      },
      borderRadius: {
        panel: "10px",
      },
      maxWidth: {
        shell: "1140px",
      },
      boxShadow: {
        panel: "0 18px 44px -28px rgba(0,0,0,0.8)",
        lift: "0 0 0 1px rgb(var(--line)), 0 28px 56px -30px rgba(0,0,0,0.85)",
      },
      keyframes: {
        rise: {
          from: { opacity: "0", transform: "translateY(14px)" },
          to: { opacity: "1", transform: "translateY(0)" },
        },
        reveal: {
          from: { opacity: "0", transform: "translateY(8px)" },
          to: { opacity: "1", transform: "translateY(0)" },
        },
        caret: {
          "0%,49%": { opacity: "1" },
          "50%,100%": { opacity: "0" },
        },
      },
      animation: {
        rise: "rise 0.6s cubic-bezier(0.16,1,0.3,1) both",
        reveal: "reveal 0.4s cubic-bezier(0.16,1,0.3,1) both",
        caret: "caret 1.1s step-end infinite",
      },
    },
  },
  plugins: [],
} satisfies Config;
