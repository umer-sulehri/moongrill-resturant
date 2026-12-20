import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** An input with its name written above it. Tapping the name goes to the input. */
export function Field({ label, className, children }: { label: string; className?: string; children: ReactNode }) {
  return (
    <label className={cn("block min-w-0 space-y-1 text-xs font-medium", className)}>
      <span className="block">{label}</span>
      {children}
    </label>
  );
}
