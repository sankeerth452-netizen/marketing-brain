import type { Metadata } from "next";
import { viewerFor } from "@/lib/access/page";
import { FINANCE_LABEL, ROLE_LABEL, can } from "@/lib/access/viewer";
import { appointedAgencies } from "@/lib/data/channels";
import { listMembers, type Member } from "@/lib/data/team";
import { invite, removeAccess } from "./actions";
import { InviteForm, RemoveButton } from "./TeamForms";

export const metadata: Metadata = { title: "Team" };

type Props = { params: Promise<{ brand: string }> };

export default async function TeamPage({ params }: Props) {
  const v = await viewerFor((await params).brand);
  const manager = can(v, "manage_team");
  const [members, agencies] = await Promise.all([listMembers(v), manager ? appointedAgencies(v) : Promise.resolve([])]);

  // Brand staff first, then each agency by name.
  const byAgency = new Map<string, Member[]>();
  for (const m of members) if (m.agencyName) byAgency.set(m.agencyName, [...(byAgency.get(m.agencyName) ?? []), m]);
  const ordered: [string, Member[]][] = [
    [`${v.brandName} team`, members.filter((m) => !m.agencyId)],
    ...[...byAgency.entries()].sort(([a], [b]) => a.localeCompare(b)),
  ];

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Team</h1>
          <p className="sub">Everyone who can open {v.brandName} right now.</p>
        </div>
      </div>

      {ordered.map(([group, people]) => (
        <section key={group} className="section" style={{ marginTop: 24 }}>
          <h2>{group}</h2>
          <table className="list team">
            <thead>
              <tr>
                <th>Name</th>
                <th>Email</th>
                <th>Role</th>
                {manager && <th>Finance</th>}
                {manager && <th aria-label="Actions" />}
              </tr>
            </thead>
            <tbody>
              {people.map((m) => (
                <tr key={m.membershipId}>
                  <td>{m.name}{m.userId === v.userId ? <span className="muted"> (you)</span> : null}</td>
                  <td className="muted">{m.email}</td>
                  <td>{ROLE_LABEL[m.role]}</td>
                  {manager && <td className="muted">{FINANCE_LABEL[m.finance]}</td>}
                  {manager && (
                    <td style={{ textAlign: "right" }}>
                      {m.userId !== v.userId && <RemoveButton action={removeAccess.bind(null, v.brandSlug, m.membershipId)} name={m.name} />}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ))}

      {manager && (
        <section className="section">
          <h2>Invite someone</h2>
          <div className="card" style={{ maxWidth: 720 }}>
            <InviteForm action={invite.bind(null, v.brandSlug)} agencies={agencies} />
          </div>
        </section>
      )}
    </>
  );
}
