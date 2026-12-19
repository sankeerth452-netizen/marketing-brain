import { PrismaClient } from "@prisma/client";

// Only src/lib/data/ (brand tables) and src/lib/auth/ (users and sign-in links) may import this.
// tests/data-layer-guard.test.ts fails the build if anything else does.
const g = globalThis as unknown as { prisma?: PrismaClient };
export const db = g.prisma ?? new PrismaClient();
if (process.env.NODE_ENV !== "production") g.prisma = db;
