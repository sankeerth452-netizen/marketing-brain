"use client";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="center">
      <div className="card auth-card">
        <h1>Something went wrong on our side</h1>
        <p className="lead">Nothing you did caused this. Please try again.</p>
        <button className="btn" onClick={reset}>Try again</button>
      </div>
    </main>
  );
}
