"use client";

// "Draft it for me": sends the form's current values to a server action, then fills the fields it
// returns (matched by name). Nothing is saved: the person checks the draft and saves it themselves.
import { Sparkles } from "lucide-react";
import { useRef, useState, useTransition } from "react";
import { toast } from "sonner";

export type DraftReply = { fields?: Record<string, string>; provider?: "claude" | "builtin"; note?: string; error?: string };

export function DraftButton({ action, label = "Draft it for me", hint }: { action: (fd: FormData) => Promise<DraftReply>; label?: string; hint?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pending, start] = useTransition();
  const [note, setNote] = useState<{ text: string; claude: boolean } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = () => {
    const form = ref.current?.closest("form");
    if (!form) return;
    setError(null);
    start(async () => {
      const r = await action(new FormData(form));
      if (r.error || !r.fields) {
        setError(r.error ?? "Couldn't draft this just now.");
        return;
      }
      let filled = 0;
      for (const [name, value] of Object.entries(r.fields)) {
        const el = form.elements.namedItem(name);
        if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement) {
          el.value = value;
          el.dispatchEvent(new Event("input", { bubbles: true }));
          el.dispatchEvent(new Event("change", { bubbles: true }));
          filled++;
        }
      }
      setNote({ text: r.note ?? "", claude: r.provider === "claude" });
      toast.success(filled ? "Draft filled in. Check it before saving." : "Nothing to fill in.");
    });
  };

  return (
    <div className="draft-bar" ref={ref}>
      <button type="button" className="btn secondary draft-btn" onClick={run} disabled={pending} aria-busy={pending}>
        <Sparkles size={15} aria-hidden /> {pending ? "Drafting…" : label}
      </button>
      {error ? <span className="draft-note error" role="alert">{error}</span> : note ? <span className="draft-note"><span className={`ai-chip${note.claude ? " is-claude" : ""}`}>{note.claude ? "Claude" : "Simple rules"}</span>{note.text}</span> : hint ? <span className="draft-note muted">{hint}</span> : null}
    </div>
  );
}
