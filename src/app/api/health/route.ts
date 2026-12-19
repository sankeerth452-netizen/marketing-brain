import { databaseUp } from "@/lib/data/health";

export const dynamic = "force-dynamic";

export async function GET() {
  const db = await databaseUp();
  return Response.json({ ok: db, db }, { status: db ? 200 : 503 });
}
