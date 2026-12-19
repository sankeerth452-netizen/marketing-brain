// In-memory sliding window. Fine while the app runs as one instance; move to Postgres or Redis if it scales out.
const hits = new Map<string, number[]>();

/** True if this use is allowed; false once `max` uses have happened within `windowMs`. */
export function rateLimit(key: string, max: number, windowMs: number, now = Date.now()): boolean {
  const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  if (recent.length >= max) {
    hits.set(key, recent);
    return false;
  }
  recent.push(now);
  hits.set(key, recent);
  return true;
}

export function resetRateLimits() {
  hits.clear();
}
