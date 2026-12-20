"use client";

import { Printer } from "lucide-react";

/** Opens the browser's print dialog, where the page can also be saved as a PDF. */
export function PrintButton({ label = "Print or save as PDF" }: { label?: string }) {
  return (
    <button type="button" className="btn" onClick={() => window.print()}>
      <Printer aria-hidden />
      {label}
    </button>
  );
}
