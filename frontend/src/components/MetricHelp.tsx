"use client";

import { HelpCircle } from "lucide-react";
import { useState } from "react";

interface MetricHelpProps {
  title: string;
  body: string;
  align?: "left" | "right";
}

export default function MetricHelp({ title, body, align = "left" }: MetricHelpProps) {
  const [open, setOpen] = useState(false);

  return (
    <span
      className="relative inline-flex items-center"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <button
        type="button"
        aria-label={`Explain ${title}`}
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        className="inline-flex h-4 w-4 items-center justify-center rounded-full text-[var(--text-muted)] transition-colors hover:text-[var(--text-primary)] cursor-pointer"
      >
        <HelpCircle className="h-3.5 w-3.5" strokeWidth={1.75} />
      </button>
      {open && (
        <span
          role="tooltip"
          className={`popover-enter absolute top-full z-40 mt-2 w-[250px] rounded-[10px] border border-[var(--border-strong)] bg-white p-3 text-left text-[11.5px] font-normal leading-relaxed text-[var(--text-secondary)] shadow-lg ${
            align === "right" ? "right-0" : "left-0"
          }`}
        >
          <span className="block font-medium text-[var(--text-primary)]">{title}</span>
          <span className="mt-1 block">{body}</span>
        </span>
      )}
    </span>
  );
}
