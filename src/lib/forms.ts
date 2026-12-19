/** What a form action hands back to its form. */
export type FormState = { error?: string; done?: string } | undefined;

/** A FormData's text fields as a plain object (files and repeated keys are not used in our forms). */
export function fields(fd: FormData): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of fd.entries()) if (typeof v === "string" && !k.startsWith("$")) out[k] = v;
  return out;
}
