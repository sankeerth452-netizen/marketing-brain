import type { Prisma } from "@prisma/client";
import { db } from "../db";

type Tx = Prisma.TransactionClient;

export type AuditInput = {
  brandId?: string | null;
  userId?: string | null;
  action: string;
  recordType?: string;
  recordId?: string;
  detail?: Prisma.InputJsonValue;
};

/** Record who did what. Pass the transaction so the audit row commits with the change it describes. */
export async function recordAudit(e: AuditInput, tx: Tx = db) {
  await tx.auditEvent.create({ data: { ...e, brandId: e.brandId ?? null, userId: e.userId ?? null } });
}
