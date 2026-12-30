"use client";

// Admin team & roles (design: "team"): who can sign in to this console, with
// which role, and what each role can open. Super admins only.

import { useState } from "react";
import { Check, Minus } from "lucide-react";
import { ago, num, shortDate } from "../console/format";
import {
  Btn,
  EmptyState,
  ErrorState,
  FilterTabs,
  LoadingState,
  PageHeader,
  Panel,
  Pill,
  Table,
  TableCard,
  Td,
  Th,
  THead,
  Tr,
  WhoCell,
} from "../console/ui";
import InviteDrawer from "./InviteDrawer";
import ManageAdminDrawer from "./ManageAdminDrawer";
import { ROLE_LABEL, useTeam, type AdminRole } from "./api";

type Tab = "people" | "roles";

// What each role can open. Kept in step with the console menu
// (components/SuperAdmin/console/nav.ts) and requireSuperAdmin({ superOnly }).
const SHARED = [
  "Verification, businesses and customers",
  "Bookings & orders, refunds & disputes",
  "Featured, events, promo codes, categories, reviews and the blog",
  "Reports, Ask WHA, campaigns and support tickets",
  "Audit log (accounts and content)",
];
const SUPER_ONLY = [
  "Payouts",
  "Fees & plans",
  "Rewards points",
  "Admin team & roles",
  "Platform settings",
  "Audit log for money and settings",
];

const ROLES: { role: AdminRole; about: string }[] = [
  { role: "super", about: "Can open and change everything in this console." },
  { role: "admin", about: "Runs day-to-day operations. Can’t open money, the admin team or platform settings." },
];

export default function TeamScreen() {
  const [tab, setTab] = useState<Tab>("people");
  const [inviting, setInviting] = useState(false);
  // A new key each time the invite form opens, so it always starts empty.
  const [formKey, setFormKey] = useState(0);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [managing, setManaging] = useState(false);

  const team = useTeam();
  const people = team.data?.data ?? [];
  const counts = team.data?.counts;
  const selected = people.find((p) => p.id === selectedId) ?? null;

  return (
    <>
      <PageHeader
        title="Admin team & roles"
        sub="Who can sign in to this console and what they can do"
        actions={
          <Btn
            variant="primary"
            onClick={() => {
              setFormKey((k) => k + 1);
              setInviting(true);
            }}>
            Invite admin
          </Btn>
        }
      />

      <FilterTabs<Tab>
        label="Admin team"
        tabs={[
          { key: "people", label: "People", count: team.data ? people.length : undefined },
          { key: "roles", label: "Roles" },
        ]}
        value={tab}
        onChange={setTab}
      />

      {tab === "people" ? (
        <>
          <TableCard label="Admins">
            {team.isPending ? (
              <LoadingState label="Loading the admin team" />
            ) : team.isError ? (
              <ErrorState onRetry={() => team.refetch()} what="the admin team" />
            ) : people.length === 0 ? (
              <EmptyState>No admins found.</EmptyState>
            ) : (
              <Table>
                <THead>
                  <Th first>Person</Th>
                  <Th>Role</Th>
                  <Th>2-step sign-in</Th>
                  <Th>Last sign-in</Th>
                  <Th>Status</Th>
                  <Th />
                </THead>
                <tbody>
                  {people.map((p) => (
                    <Tr key={p.id}>
                      <Td first>
                        <WhoCell name={p.name || p.email} sub={p.email} src={p.image} />
                      </Td>
                      <Td>
                        <Pill tone={p.role === "super" ? "navy" : "blue"}>{ROLE_LABEL[p.role]}</Pill>
                      </Td>
                      <Td className="text-wha-muted">Not available</Td>
                      <Td>
                        {p.last_login_at ? (
                          <span title={shortDate(p.last_login_at)}>{ago(p.last_login_at)}</span>
                        ) : (
                          <span className="text-wha-muted">None recorded</span>
                        )}
                      </Td>
                      <Td>
                        {p.last_login_at ? <Pill tone="green">Active</Pill> : <Pill tone="amber">Hasn’t signed in</Pill>}
                      </Td>
                      <Td last right>
                        {p.is_you ? (
                          <Pill>You</Pill>
                        ) : (
                          <Btn
                            size="sm"
                            aria-label={`Manage ${p.name || p.email}`}
                            onClick={() => {
                              setSelectedId(p.id);
                              setManaging(true);
                            }}>
                            Manage
                          </Btn>
                        )}
                      </Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            )}
          </TableCard>
          <p className="m-0 text-[13px] leading-5 text-wha-muted">
            2-step sign-in isn’t available for this console yet. Sign-ins have only been recorded since this page was added,
            so “Hasn’t signed in” can also mean someone hasn’t signed in since then. You can’t change your own role or remove
            your own access; another super admin has to do it.
          </p>
        </>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {ROLES.map(({ role, about }) => (
            <Panel
              key={role}
              title={ROLE_LABEL[role]}
              aside={counts ? `${num(counts[role])} ${counts[role] === 1 ? "person" : "people"}` : team.isError ? "Count not available" : "…"}>
              <p className="m-0 mb-3 text-sm text-wha-ink-2">{about}</p>
              <ul className="m-0 flex list-none flex-col gap-2 p-0 text-sm">
                {SHARED.map((s) => (
                  <RoleLine key={s} can>
                    {s}
                  </RoleLine>
                ))}
                {SUPER_ONLY.map((s) => (
                  <RoleLine key={s} can={role === "super"}>
                    {s}
                  </RoleLine>
                ))}
              </ul>
            </Panel>
          ))}
        </div>
      )}

      <InviteDrawer key={formKey} open={inviting} onClose={() => setInviting(false)} />
      <ManageAdminDrawer key={selectedId ?? "none"} admin={selected} open={managing && !!selected} onClose={() => setManaging(false)} />
    </>
  );
}

function RoleLine({ can, children }: { can: boolean; children: React.ReactNode }) {
  return (
    <li className={can ? "flex items-start gap-2 text-wha-navy" : "flex items-start gap-2 text-wha-muted"}>
      {can ? (
        <Check aria-hidden="true" size={16} strokeWidth={2.4} className="mt-0.5 shrink-0 text-[#1C7A45]" />
      ) : (
        <Minus aria-hidden="true" size={16} strokeWidth={2.4} className="mt-0.5 shrink-0" />
      )}
      <span>
        <span className="sr-only">{can ? "Can open: " : "Can’t open: "}</span>
        {children}
      </span>
    </li>
  );
}
