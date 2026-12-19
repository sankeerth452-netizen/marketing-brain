import { db } from "../db";

/** True when the database answers. Used by the health check Render polls. */
export async function databaseUp(): Promise<boolean> {
  try {
    await db.$queryRaw`SELECT 1`;
    return true;
  } catch {
    return false;
  }
}
