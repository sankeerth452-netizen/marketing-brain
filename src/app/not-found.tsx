import Link from "next/link";

export default function NotFound() {
  return (
    <main className="center">
      <div className="card auth-card">
        <h1>We couldn&apos;t find that page</h1>
        <p className="lead">It may have moved, or you may not have access to it.</p>
        <Link className="btn" href="/">Go to your brands</Link>
      </div>
    </main>
  );
}
