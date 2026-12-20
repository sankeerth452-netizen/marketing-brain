import type { TaskStatus } from "@prisma/client";

export const statusTone = (s: TaskStatus) => (s === "done" ? "good" : s === "doing" ? "info" : s === "cancelled" ? undefined : "warn");
