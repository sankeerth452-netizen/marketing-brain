import type { ProposalStatus } from "@prisma/client";

export const tone = (s: ProposalStatus) => (s === "accepted" || s === "amended" ? "good" : s === "dismissed" ? "bad" : s === "draft" ? undefined : "warn");
