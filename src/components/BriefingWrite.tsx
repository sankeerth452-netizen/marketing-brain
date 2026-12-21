"use client";

import { Sparkles } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";

export function BriefingWrite({ action, again }: { action: () => Promise<{ error?: string; done?: string }>; again: boolean }) {
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <button
      type="button"
      className="btn secondary draft-btn"
      disabled={pending}
      aria-busy={pending}
      onClick={() =>
        start(async () => {
          const r = await action();
          if (r.error) toast.error(r.error);
          else {
            toast.success(r.done ?? "Done.");
            router.refresh();
          }
        })
      }
    >
      <Sparkles size={15} aria-hidden /> {pending ? "Writing…" : again ? "Write it again" : "Have Claude write it"}
    </button>
  );
}
