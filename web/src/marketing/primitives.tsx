import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { cn } from "@/lib/utils";

/** Mono kicker label above a section heading — the "system voice". */
export function Eyebrow({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <p className={cn("flex items-center gap-2.5 font-mono text-eyebrow uppercase text-fg-faint", className)}>
      <span className="h-1.5 w-1.5 shrink-0 bg-accent" aria-hidden />
      <span>{children}</span>
    </p>
  );
}

/** Section shell — consistent max width + horizontal padding. */
export function Section({
  id,
  children,
  className,
}: {
  id?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section id={id} className={cn("mx-auto w-full max-w-shell scroll-mt-20 px-6 sm:px-8", className)}>
      {children}
    </section>
  );
}

const actionBase =
  "inline-flex items-center justify-center gap-2 rounded-md font-sans font-medium transition-[background-color,border-color,filter,transform] duration-150 active:translate-y-px focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface disabled:pointer-events-none disabled:opacity-50";

const actionVariant = {
  primary: "bg-accent text-accent-ink hover:brightness-110",
  ghost: "border border-line text-fg hover:border-fg-faint hover:bg-surface-raised",
};

const actionSize = {
  sm: "h-10 px-4 text-sm",
  md: "h-11 px-5 text-sm",
};

type ActionProps = {
  children: ReactNode;
  variant?: keyof typeof actionVariant;
  size?: keyof typeof actionSize;
  className?: string;
  to?: string;
  href?: string;
  onClick?: () => void;
};

/** A link styled as a button. `to` = in-app route, `href` = anchor or external. */
export function Action({
  children,
  variant = "primary",
  size = "md",
  className,
  to,
  href,
  onClick,
}: ActionProps) {
  const cls = cn(actionBase, actionVariant[variant], actionSize[size], className);
  if (to) {
    return (
      <Link to={to} className={cls} onClick={onClick}>
        {children}
      </Link>
    );
  }
  const external = href?.startsWith("http");
  return (
    <a
      href={href}
      className={cls}
      onClick={onClick}
      {...(external ? { target: "_blank", rel: "noreferrer" } : {})}
    >
      {children}
    </a>
  );
}
