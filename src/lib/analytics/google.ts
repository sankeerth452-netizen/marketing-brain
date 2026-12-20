// Reading daily figures from Google Analytics 4 and Search Console with a service account.
// The brand adds the service account's email to its GA4 property and Search Console site as a
// read-only user; nothing here can change anything in Google.
import { importPKCS8, SignJWT } from "jose";

export type MetricRow = { day: string; page: string; metric: string; value: number };

/** What each figure means, shown beside every comparison. */
export const METRIC_DEFINITIONS: Record<string, string> = {
  sessions: "Visits that started on the page (Google Analytics 4, sessions by landing page).",
  conversions: "Key events, such as purchases, in visits that started on the page (Google Analytics 4).",
  clicks: "Clicks from Google Search results to the page (Search Console).",
  impressions: "Times the page appeared in Google Search results (Search Console).",
};

type ServiceAccount = { client_email: string; private_key: string };

export function serviceAccount(): ServiceAccount | null {
  const raw = process.env.GOOGLE_SERVICE_ACCOUNT_JSON;
  if (!raw) return null;
  try {
    const sa = JSON.parse(raw.trim().startsWith("{") ? raw : Buffer.from(raw, "base64").toString("utf8")) as ServiceAccount;
    return sa.client_email && sa.private_key ? sa : null;
  } catch {
    return null;
  }
}

/** The account the brand must give read access to, or null when Google isn't set up. */
export const googleAccountEmail = () => serviceAccount()?.client_email ?? null;

let token: { value: string; expires: number; scope: string } | null = null;

async function accessToken(scope: string): Promise<string> {
  if (token && token.scope === scope && token.expires > Date.now() + 60_000) return token.value;
  const sa = serviceAccount();
  if (!sa) throw new Error("Google access isn't set up yet (GOOGLE_SERVICE_ACCOUNT_JSON).");
  const key = await importPKCS8(sa.private_key, "RS256");
  const now = Math.floor(Date.now() / 1000);
  const assertion = await new SignJWT({ scope })
    .setProtectedHeader({ alg: "RS256", typ: "JWT" })
    .setIssuer(sa.client_email)
    .setAudience("https://oauth2.googleapis.com/token")
    .setIssuedAt(now)
    .setExpirationTime(now + 3600)
    .sign(key);
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }),
  });
  if (!res.ok) throw new Error(`Google sign-in failed (${res.status}).`);
  const body = (await res.json()) as { access_token: string; expires_in: number };
  token = { value: body.access_token, expires: Date.now() + body.expires_in * 1000, scope };
  return token.value;
}

const ymd = (s: string) => `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`;
const pathOnly = (url: string) => {
  try {
    return new URL(url).pathname || "/";
  } catch {
    return url.split("?")[0] || "/";
  }
};

/** GA4: sessions and key events by landing page and day. */
export async function fetchGa4(property: string, from: string, to: string): Promise<MetricRow[]> {
  const t = await accessToken("https://www.googleapis.com/auth/analytics.readonly");
  const out: MetricRow[] = [];
  let offset = 0;
  for (;;) {
    const res = await fetch(`https://analyticsdata.googleapis.com/v1beta/properties/${encodeURIComponent(property)}:runReport`, {
      method: "POST",
      headers: { Authorization: `Bearer ${t}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        dateRanges: [{ startDate: from, endDate: to }],
        dimensions: [{ name: "date" }, { name: "landingPage" }],
        metrics: [{ name: "sessions" }, { name: "keyEvents" }],
        limit: 25000,
        offset,
      }),
    });
    if (!res.ok) throw new Error(`Google Analytics returned ${res.status}: ${(await res.text()).slice(0, 200)}`);
    const body = (await res.json()) as { rows?: { dimensionValues: { value: string }[]; metricValues: { value: string }[] }[]; rowCount?: number };
    for (const r of body.rows ?? []) {
      const day = ymd(r.dimensionValues[0].value);
      const page = pathOnly(r.dimensionValues[1].value);
      out.push({ day, page, metric: "sessions", value: Number(r.metricValues[0].value) });
      out.push({ day, page, metric: "conversions", value: Number(r.metricValues[1].value) });
    }
    offset += body.rows?.length ?? 0;
    if (!body.rows?.length || offset >= (body.rowCount ?? 0)) break;
  }
  return out;
}

/** Search Console: clicks and impressions by page and day. */
export async function fetchSearchConsole(site: string, from: string, to: string): Promise<MetricRow[]> {
  const t = await accessToken("https://www.googleapis.com/auth/webmasters.readonly");
  const out: MetricRow[] = [];
  let startRow = 0;
  for (;;) {
    const res = await fetch(`https://searchconsole.googleapis.com/webmasters/v3/sites/${encodeURIComponent(site)}/searchAnalytics/query`, {
      method: "POST",
      headers: { Authorization: `Bearer ${t}`, "Content-Type": "application/json" },
      body: JSON.stringify({ startDate: from, endDate: to, dimensions: ["date", "page"], rowLimit: 25000, startRow, dataState: "all" }),
    });
    if (!res.ok) throw new Error(`Search Console returned ${res.status}: ${(await res.text()).slice(0, 200)}`);
    const body = (await res.json()) as { rows?: { keys: string[]; clicks: number; impressions: number }[] };
    for (const r of body.rows ?? []) {
      const page = pathOnly(r.keys[1]);
      out.push({ day: r.keys[0], page, metric: "clicks", value: r.clicks });
      out.push({ day: r.keys[0], page, metric: "impressions", value: r.impressions });
    }
    if (!body.rows || body.rows.length < 25000) break;
    startRow += body.rows.length;
  }
  return out;
}

/**
 * Illustrative figures for the demo and tests: steady pages with weekly rhythm, plus new pages that
 * start on their release day. Deterministic, so the same day always gives the same number.
 */
export function sampleRows(pages: { page: string; base: number; startsOn?: string; growth?: number; liftFrom?: string; lift?: number }[], from: string, to: string): MetricRow[] {
  const out: MetricRow[] = [];
  const start = new Date(`${from}T00:00:00Z`).getTime();
  const end = new Date(`${to}T00:00:00Z`).getTime();
  for (let t = start; t <= end; t += 86_400_000) {
    const day = new Date(t).toISOString().slice(0, 10);
    const dow = new Date(t).getUTCDay();
    for (const p of pages) {
      if (p.startsOn && day < p.startsOn) continue;
      const age = p.startsOn ? (t - new Date(`${p.startsOn}T00:00:00Z`).getTime()) / 86_400_000 : 0;
      const ramp = p.startsOn ? Math.min(1, 0.25 + age / 21) : 1;
      const weekly = dow === 0 || dow === 6 ? 1.15 : 1;
      let h = 0;
      for (const c of `${p.page}${day}`) h = (h * 31 + c.charCodeAt(0)) >>> 0;
      const noise = 0.9 + (h % 200) / 1000;
      const lift = p.liftFrom && day >= p.liftFrom ? 1 + (p.lift ?? 0) : 1;
      const sessions = Math.round(p.base * ramp * weekly * noise * lift * (1 + (p.growth ?? 0) * Math.max(0, age) / 30));
      out.push({ day, page: p.page, metric: "sessions", value: sessions });
      out.push({ day, page: p.page, metric: "conversions", value: Math.round(sessions * 0.021 * noise) });
      out.push({ day, page: p.page, metric: "clicks", value: Math.round(sessions * 0.55) });
      out.push({ day, page: p.page, metric: "impressions", value: Math.round(sessions * 9.5 * noise) });
    }
  }
  return out;
}
