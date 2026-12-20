// Small display helpers shared by the pages.
import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { ago, formatDay } from "@/lib/dates";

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
