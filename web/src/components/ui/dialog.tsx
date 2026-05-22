import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function Dialog({ open, onClose, children, className }: { open: boolean; onClose: () => void; children: ReactNode; className?: string }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40" onClick={onClose}>
      <div className={cn("w-full max-w-md rounded-lg bg-white p-6 shadow-xl", className)} onClick={(e) => e.stopPropagation()}>
        {children}
      </div>
    </div>
  );
}
