import { isBrandStaff, type Viewer } from "../access/viewer";
import { todayIn } from "../dates";
import { db } from "../db";

const currentOn = (today: Date) => ({ startsOn: { lte: today }, OR: [{ endsOn: null }, { endsOn: { gte: today } }] });

export type ChannelCover = {
  id: string;
  slug: string;
  name: string;
  agencies: { id: string; name: string; since: Date }[];
};

/** The brand's channels and which agency covers each one today. Visible to everyone on the brand. */
export async function listChannelCover(v: Viewer): Promise<ChannelCover[]> {
  const today = todayIn(v.brandTimezone);
  const channels = await db.channel.findMany({
    where: { brandId: v.brandId },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    include: { appointments: { where: currentOn(today), include: { agency: true }, orderBy: { startsOn: "asc" } } },
  });
  return channels.map((c) => ({
    id: c.id,
    slug: c.slug,
    name: c.name,
    agencies: c.appointments.map((a) => ({ id: a.agency.id, name: a.agency.name, since: a.startsOn })),
  }));
}

/** Channels this viewer may post on: brand staff on any, an agency only on the channels it covers. */
export async function postableChannels(v: Viewer): Promise<{ id: string; slug: string; name: string }[]> {
  const today = todayIn(v.brandTimezone);
  return db.channel.findMany({
    where: {
      brandId: v.brandId,
      ...(isBrandStaff(v) ? {} : { appointments: { some: { agencyId: v.agencyId ?? "", ...currentOn(today) } } }),
    },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    select: { id: true, slug: true, name: true },
  });
}

/** Agencies with a current appointment on the viewer's brand. */
export async function appointedAgencies(v: Viewer): Promise<{ id: string; name: string }[]> {
  const today = todayIn(v.brandTimezone);
  return db.agency.findMany({
    where: { appointments: { some: { brandId: v.brandId, ...currentOn(today) } } },
    orderBy: { name: "asc" },
    select: { id: true, name: true },
  });
}
