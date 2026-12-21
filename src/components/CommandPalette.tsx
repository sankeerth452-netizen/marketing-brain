"use client";
// Cmd+K (Ctrl+K on Windows): jump to any page, start common work, or search every record you can see.
import { Command } from "cmdk";
import { ArrowRight, CornerDownLeft, Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { SearchHit } from "@/lib/data/search";

export type PaletteLink = { label: string; href: string; group: string; hint?: string };

export const openPalette = () => window.dispatchEvent(new Event("open-palette"));

export function CommandPalette({ links, search }: { links: PaletteLink[]; search: (q: string) => Promise<SearchHit[]> }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [busy, setBusy] = useState(false);
  const ticket = useRef(0);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((o) => !o);
      }
    };
    const onOpen = () => setOpen(true);
    window.addEventListener("keydown", onKey);
    window.addEventListener("open-palette", onOpen);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("open-palette", onOpen);
    };
  }, []);

  useEffect(() => {
    const text = q.trim();
    if (text.length < 2) {
      setHits([]);
      setBusy(false);
      return;
    }
    const mine = ++ticket.current;
    setBusy(true);
    const t = setTimeout(async () => {
      try {
        const found = await search(text);
        if (mine === ticket.current) setHits(found);
      } finally {
        if (mine === ticket.current) setBusy(false);
      }
    }, 180);
    return () => clearTimeout(t);
  }, [q, search]);

  const go = (href: string) => {
    setOpen(false);
    setQ("");
    router.push(href);
  };

  const groups = [...new Set(links.map((l) => l.group))];
  const hitGroups = [...new Set(hits.map((h) => h.group))];

  return (
    <Command.Dialog open={open} onOpenChange={setOpen} label="Search or jump to" className="palette" overlayClassName="palette-scrim" loop>
      <div className="palette-input">
        <Search aria-hidden />
        <Command.Input value={q} onValueChange={setQ} placeholder="Search updates, tasks, campaigns, or jump to a page…" />
        <kbd>esc</kbd>
      </div>
      <Command.List className="palette-list">
        <Command.Empty>{busy ? "Searching…" : q.trim().length >= 2 ? "Nothing matches that." : "Type to search."}</Command.Empty>
        {hitGroups.map((g) => (
          <Command.Group key={g} heading={g}>
            {hits.filter((h) => h.group === g).map((h) => (
              <Command.Item key={`${g}-${h.id}`} value={`${g} ${h.title} ${h.sub} ${q}`} onSelect={() => go(h.href)}>
                <span className={`palette-dot${h.channelSlug ? ` ch-${h.channelSlug}` : ""}`} aria-hidden />
                <span className="palette-title">{h.title}</span>
                <span className="palette-sub">{h.sub}</span>
                <CornerDownLeft className="palette-enter" aria-hidden />
              </Command.Item>
            ))}
          </Command.Group>
        ))}
        {groups.map((g) => (
          <Command.Group key={g} heading={g}>
            {links.filter((l) => l.group === g).map((l) => (
              <Command.Item key={l.href + l.label} value={`${l.group} ${l.label} ${l.hint ?? ""}`} onSelect={() => go(l.href)}>
                <ArrowRight className="palette-icon" aria-hidden />
                <span className="palette-title">{l.label}</span>
                {l.hint && <span className="palette-sub">{l.hint}</span>}
                <CornerDownLeft className="palette-enter" aria-hidden />
              </Command.Item>
            ))}
          </Command.Group>
        ))}
      </Command.List>
      <div className="palette-foot"><span><kbd>↑</kbd><kbd>↓</kbd> to move</span><span><kbd>↵</kbd> to open</span><span><kbd>⌘</kbd><kbd>K</kbd> to close</span></div>
    </Command.Dialog>
  );
}
