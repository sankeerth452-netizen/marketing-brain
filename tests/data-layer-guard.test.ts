// The one-data-layer rule, checked on every run: only src/lib/data/ may query brand tables, and
// src/lib/auth/ may touch only people and sign-in links. A page that queried the database directly
// could forget the sharing filter, so this fails before that can ship.
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const SRC = path.resolve("src");
const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((f) => {
    const p = path.join(dir, f);
    return statSync(p).isDirectory() ? files(p) : /\.(ts|tsx)$/.test(f) ? [p] : [];
  });

const rel = (p: string) => path.relative(SRC, p).split(path.sep).join("/");
const importsDb = (code: string) => /from\s+["'](@\/lib\/db|(\.\.?\/)+db)["']/.test(code) || /@prisma\/client["'];?\s*$/m.test(code) && /new PrismaClient/.test(code);

describe("one data layer", () => {
  const all = files(SRC);

  it("finds the source files", () => {
    expect(all.length).toBeGreaterThan(20);
  });

  it("nothing outside lib/data and lib/auth imports the database", () => {
    const offenders = all.filter((f) => {
      const r = rel(f);
      if (r === "lib/db.ts" || r.startsWith("lib/data/") || r.startsWith("lib/auth/")) return false;
      return importsDb(readFileSync(f, "utf8"));
    });
    expect(offenders.map(rel)).toEqual([]);
  });

  it("lib/auth only touches people and sign-in links", () => {
    for (const f of all.filter((x) => rel(x).startsWith("lib/auth/"))) {
      const tables = [...readFileSync(f, "utf8").matchAll(/\bdb\.(\w+)/g)].map((m) => m[1]);
      expect(tables.filter((t) => !["user", "loginToken"].includes(t)), rel(f)).toEqual([]);
    }
  });
});
