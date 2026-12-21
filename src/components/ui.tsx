// Small display helpers shared by the pages.
import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { ago, formatDay, formatMonth, shiftMonth, toMonth } from "@/lib/dates";

export function PageHead({ title, sub, children, back }: { title: string; sub?: React.ReactNode; children?: React.ReactNode; back?: { href: string; label: string } }) {
  return (
    <>
      {back && <Link href={back.href} className="crumb"><ChevronLeft aria-hidden />{back.label}</Link>}
      <div className="page-head" style={back ? { marginTop: 10 } : undefined}>
        <div>
          <h1>{title}</h1>
          {sub && <p className="sub">{sub}</p>}
        </div>
        {children && <div className="actions">{children}</div>}
      </div>
    </>
  );
}

export function Day({ d, today, withAgo }: { d: Date | null | undefined; today: Date; withAgo?: boolean }) {
  if (!d) return <span className="muted">not set</span>;
  return (
    <time dateTime={d.toISOString().slice(0, 10)}>
      {formatDay(d, today)}
      {withAgo ? ` (${ago(d, today)})` : ""}
    </time>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <div className="card empty">{children}</div>;
}

export function Section({ title, children, action }: { title: string; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <section className="section">
      <div className="section-head">
        <h2>{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

export function Field({ label, name, hint, children, optional }: { label: string; name: string; hint?: string; children: React.ReactNode; optional?: boolean }) {
  return (
    <div className="field">
      <label htmlFor={name}>
        {label}
        {optional && <span className="muted"> (optional)</span>}
      </label>
      {children}
      {hint && <span className="hint">{hint}</span>}
    </div>
  );
}

export const Pill = ({ tone, children }: { tone?: "good" | "warn" | "bad" | "info"; children: React.ReactNode }) => <span className={`pill ${tone ?? ""}`}>{children}</span>;

export const safeHref = (url: string | null | undefined) => !!url && /^https?:\/\//i.test(url);

export function Money({ cents, currency = "AUD" }: { cents: number; currency?: string }) {
  const v = new Intl.NumberFormat("en-AU", { minimumFractionDigits: cents % 100 ? 2 : 0, maximumFractionDigits: 2 }).format(cents / 100);
  return <>{currency === "AUD" ? `A$${v}` : `${currency} ${v}`}</>;
}

export function Select({ name, options, value, placeholder, required }: { name: string; options: { value: string; label: string }[]; value?: string | null; placeholder?: string; required?: boolean }) {
  return (
    <select id={name} name={name} defaultValue={value ?? ""} required={required}>
      {placeholder !== undefined && <option value="">{placeholder}</option>}
      {options.map((o) => (
        <option key={o.value} value={o.value}>{o.label}</option>
      ))}
    </select>
  );
}

/** The CSS class that colours a channel's marker, from its slug or its name. */
export const channelClass = (slugOrName: string | null | undefined) => {
  const k = (slugOrName ?? "").toLowerCase().trim().replace(/[\s-]+/g, "_");
  return ["seo", "paid_search", "social", "crm"].includes(k) ? `ch-${k}` : "";
};

/** A channel name with its colour dot. */
export function Channel({ name, slug }: { name: string; slug?: string | null }) {
  return <span className={`ch ${channelClass(slug ?? name)}`}>{name}</span>;
}

/** Month switcher: previous and next links plus a month box. `keep` is extra query text to carry along, like "&finance=1". */
export function MonthBar({ month, keep = "", children }: { month: Date; keep?: string; children?: React.ReactNode }) {
  return (
    <form method="get" className="monthbar no-print" aria-label="Choose the month">
      <Link className="btn quiet icon" href={`?month=${toMonth(shiftMonth(month, -1))}${keep}`} aria-label="Previous month"><ChevronLeft aria-hidden /></Link>
      <span className="month-name" aria-live="polite">{formatMonth(month)}</span>
      <Link className="btn quiet icon" href={`?month=${toMonth(shiftMonth(month, 1))}${keep}`} aria-label="Next month"><ChevronRight aria-hidden /></Link>
      <label htmlFor="month" className="sr-only">Month</label>
      <input id="month" name="month" type="month" defaultValue={toMonth(month)} />
      {children}
      <button className="btn secondary" type="submit">Show</button>
    </form>
  );
}

/** A thin bar showing how far a figure is towards its target. */
export function Progress({ value, label }: { value: number | null; label: string }) {
  if (value === null) return <div className="progress none" role="img" aria-label={`${label}: no figure yet`} />;
  const pct = Math.max(0, Math.min(1, value)) * 100;
  return (
    <div className={`progress ${value >= 1 ? "met" : value >= 0.9 ? "near" : ""}`} role="img" aria-label={`${label}: ${Math.round(value * 100)}% of target`}>
      <span style={{ width: `${pct}%` }} />
    </div>
  );
}

const AVATAR_TONES: [string, string][] = [
  ["#e6efe9", "#1d5a45"],
  ["#e8f0f8", "#2b5f8f"],
  ["#fbf0df", "#8a4f0e"],
  ["#efeaf7", "#57408a"],
  ["#fbeceb", "#a3302a"],
  ["#edf0e4", "#4d5a26"],
];

/** A person's initials in a soft circle; the colour always matches the same name. */
export function Avatar({ name, size = 28 }: { name: string; size?: number }) {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const initials = ((words[0]?.[0] ?? "?") + (words.length > 1 ? words[words.length - 1][0] : "")).toUpperCase();
  let h = 0;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const [bg, fg] = AVATAR_TONES[h % AVATAR_TONES.length];
  return (
    <span className="avatar" style={{ width: size, height: size, fontSize: Math.round(size * 0.4), background: bg, color: fg }} aria-hidden>
      {initials}
    </span>
  );
}
