// The two-panel frame for the sign-in pages: the product on the left, the form on the right.

function Wordmark() {
  return (
    <span className="wordmark">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/icon.svg" alt="" />
      Marketing Brain
    </span>
  );
}

const TEAMS: [string, string][] = [["SEO", "var(--ch-seo)"], ["Paid search", "var(--ch-paid_search)"], ["Social", "#e58aab"], ["CRM", "#a99be0"]];

export function AuthFrame({ children }: { children: React.ReactNode }) {
  return (
    <main className="auth">
      <section className="auth-panel" aria-hidden>
        <svg className="rings" viewBox="0 0 200 200" fill="none">
          <circle cx="70" cy="100" r="58" fill="#fff" />
          <circle cx="130" cy="100" r="54" stroke="#fff" strokeWidth="8" />
        </svg>
        <Wordmark />
        <p className="statement">The shared workspace for a brand and its agencies.</p>
        <div className="teams">
          {TEAMS.map(([name, color]) => <span key={name} style={{ ["--ch" as string]: color }}>{name}</span>)}
        </div>
      </section>
      <section className="auth-form">
        <div className="inner">
          <div className="mobile-mark"><Wordmark /></div>
          {children}
        </div>
      </section>
    </main>
  );
}
