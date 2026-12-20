import { z } from "zod";

const empty = (v: unknown) => (v === "" ? undefined : v);

const schema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    DATABASE_URL: z.string().min(1, "DATABASE_URL is not set"),
    SESSION_SECRET: z.string().min(32, "SESSION_SECRET must be at least 32 characters"),
    /** The public address. On Render it defaults to the address Render gives the service. */
    APP_URL: z.preprocess((v) => empty(v) ?? empty(process.env.RENDER_EXTERNAL_URL), z.url().default("http://localhost:3100")),
    EMAIL_API_KEY: z.preprocess(empty, z.string().optional()),
    EMAIL_FROM: z.preprocess(empty, z.string().optional()),
    /** Where local emails are saved when no email service is set up. */
    DEV_MAIL_DIR: z.preprocess(empty, z.string().optional()),
    /**
     * "on" for a demo site: an empty database gets the demo world, and sign-in links for the demo
     * addresses (ending in .test, which can never receive real email) appear in an on-site mailbox.
     */
    DEMO_MODE: z.preprocess(empty, z.enum(["on", "off"]).default("off")),
  })
  .refine((e) => e.NODE_ENV !== "production" || e.DEMO_MODE === "on" || (e.EMAIL_API_KEY && e.EMAIL_FROM), {
    message: "EMAIL_API_KEY and EMAIL_FROM must be set in production (or DEMO_MODE=on for a demo site)",
  });

export type Env = z.infer<typeof schema>;

let cached: Env | undefined;

/** Settings, checked on first use (not at import, so `next build` works without them). */
export function env(): Env {
  if (cached) return cached;
  const parsed = schema.safeParse(process.env);
  if (!parsed.success) {
    throw new Error(`Settings problem: ${parsed.error.issues.map((i) => i.message).join("; ")}`);
  }
  cached = parsed.data;
  return cached;
}

/** True when emails are saved locally instead of sent (local work and tests only). */
export const usesDevMail = () => env().NODE_ENV !== "production" && !env().EMAIL_API_KEY;

/** A demo site: sign-in links for demo addresses are shown on the site instead of emailed. */
export const demoMode = () => env().NODE_ENV === "production" && env().DEMO_MODE === "on";

/** Demo addresses end in .test, a name reserved so that it can never receive real email. */
export const isDemoAddress = (email: string) => /\.test$/i.test(email.trim());

/** Whether the on-site mailbox (/dev/mail) is open: locally, or on a demo site. */
export const mailboxOpen = () => usesDevMail() || demoMode();
