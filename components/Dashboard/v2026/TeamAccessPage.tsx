"use client";
// Team & roster › App access (design: team "Members" access column and
// "Add team member" invite): who can sign in to manage this business, from
// GET/POST /api/mobile/v1/businesses/:id/members and the member routes.
import { useState } from "react";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { type Member, useBusinessDetail, useMemberMutations, useMembers } from "./api";
import { ago } from "./format";
import { SectionHeader } from "./SectionTabs";
import {
  Avatar,
  Btn,
  ChipChoice,
  Drawer,
  KV,
  ModeBox,
  Notice,
  Pill,
  RowSkeleton,
  SubHeading,
  TableCard,
  td,
  th,
  theadRow,
  tr,
} from "./ui";

const ACCESS: Record<Member["role"], string> = {
  owner: "Everything, including payouts and settings",
  admin: "Calendar, clients, catalog, team and reports",
  staff: "Their own calendar and clients",
};
const ROLE_LABEL: Record<Member["role"], string> = { owner: "Owner", admin: "Admin", staff: "Staff" };

export default function TeamAccessPage() {
  const { data: biz } = useBusinessDetail();
  const { data, isPending, error } = useMembers();
  const [openId, setOpenId] = useState<string | null>(null);
  const [inviting, setInviting] = useState(false);
  const myRole = biz?.role ?? "staff";
  const canInvite = myRole === "owner" || myRole === "admin";
  const members = data ?? [];
  const selected = members.find((m) => m.id === openId) ?? null;

  return (
    <div className="flex flex-col">
      <SectionHeader
        section="team"
        actions={
          canInvite ? (
            <Btn variant="primary" onClick={() => setInviting(true)}>
              <Plus size={16} strokeWidth={2.4} aria-hidden="true" />
              Invite someone
            </Btn>
          ) : null
        }
      />
      <p className="-mt-1 mb-4 text-sm text-wha-muted">
        People who can sign in to the WHA for Business app and manage this business. Bookable team members and their shifts are under Team members and Roster.
      </p>

      <TableCard
        label="App access"
        empty={error ? `We couldn’t load the team. ${(error as Error).message}` : !isPending && members.length === 0 ? "Nobody here yet." : undefined}>
        <thead>
          <tr className={theadRow}>
            <th className={th}>Person</th>
            <th className={th}>Access</th>
            <th className={th}>Status</th>
            <th className={th}>
              <span className="sr-only">Open</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {isPending ? (
            <RowSkeleton cols={4} rows={3} />
          ) : (
            members.map((m) => (
              <tr key={m.id} className={tr}>
                <td className={td}>
                  <span className="flex items-center gap-2.5">
                    <Avatar name={m.name ?? m.email ?? "?"} image={m.image} />
                    <span className="flex flex-col">
                      <span className="font-semibold text-wha-navy">
                        {m.name ?? m.email ?? "Invited person"}
                        {m.is_you ? <span className="font-normal text-wha-muted"> (you)</span> : null}
                      </span>
                      {m.email ? <span className="text-xs text-wha-muted">{m.email}</span> : null}
                    </span>
                  </span>
                </td>
                <td className={td}>{ROLE_LABEL[m.role]}</td>
                <td className={td}>
                  {m.status === "active" ? (
                    <Pill tone="green">Active</Pill>
                  ) : m.expired ? (
                    <Pill tone="amber">Invite expired</Pill>
                  ) : (
                    <Pill tone="blue">Invited</Pill>
                  )}
                </td>
                <td className={`${td} text-right`}>
                  <Btn size="sm" onClick={() => setOpenId(m.id)} aria-label={`Open ${m.name ?? m.email ?? "member"}`}>
                    View
                  </Btn>
                </td>
              </tr>
            ))
          )}
        </tbody>
      </TableCard>

      {selected ? <MemberDrawer key={selected.id} member={selected} myRole={myRole} onClose={() => setOpenId(null)} /> : null}
      {inviting ? <InviteDrawer myRole={myRole} onClose={() => setInviting(false)} /> : null}
    </div>
  );
}

function canManage(actor: Member["role"], target: Member["role"]) {
  return actor === "owner" ? target !== "owner" : actor === "admin" ? target === "staff" : false;
}

function MemberDrawer({ member, myRole, onClose }: { member: Member; myRole: Member["role"]; onClose: () => void }) {
  const { resend, setRole, remove } = useMemberMutations();
  const [mode, setMode] = useState<null | "role" | "remove">(null);
  const [role, setRoleChoice] = useState<"admin" | "staff" | null>(null);
  const [banner, setBanner] = useState<string | null>(null);
  const manage = canManage(myRole, member.role);
  const name = member.name ?? member.email ?? "Invited person";
  const fail = (e: Error) => toast.error(e.message);

  return (
    <Drawer
      open
      onClose={onClose}
      title={name}
      avatar={<Avatar name={name} image={member.image} size={52} />}
      pill={<Pill tone="blue">{ROLE_LABEL[member.role]}</Pill>}
      subs={[member.email ?? "", member.status === "active" ? (member.joined_at ? `Joined ${ago(member.joined_at)}` : "") : `Invited ${ago(member.invite_sent_at)}`]}
      footer={
        mode === "role" ? (
          <>
            <Btn onClick={() => setMode(null)}>Back</Btn>
            <Btn
              variant="primary"
              disabled={!role || setRole.isPending}
              onClick={() =>
                setRole.mutate(
                  { memberId: member.id, role: role! },
                  {
                    onSuccess: () => {
                      setBanner(`Access changed to ${ROLE_LABEL[role!]}.`);
                      setMode(null);
                    },
                    onError: fail,
                  },
                )
              }>
              Save
            </Btn>
          </>
        ) : mode === "remove" ? (
          <>
            <Btn onClick={() => setMode(null)}>Back</Btn>
            <Btn
              variant="danger"
              disabled={remove.isPending}
              onClick={() =>
                remove.mutate(member.id, {
                  onSuccess: () => {
                    toast.success(member.status === "invited" ? "Invite cancelled" : "Removed from the team");
                    onClose();
                  },
                  onError: fail,
                })
              }>
              {member.status === "invited" ? "Cancel invite" : "Remove"}
            </Btn>
          </>
        ) : (
          <Btn variant="primary" onClick={onClose}>
            Done
          </Btn>
        )
      }>
      {banner ? <Notice tone="green">{banner}</Notice> : null}
      {mode === "role" ? (
        <ModeBox title="Change access" hint="Admins can do everything except payouts and closing the business.">
          <ChipChoice
            label="Access"
            options={(myRole === "owner" ? (["admin", "staff"] as const) : (["staff"] as const)).map((r) => ({ value: r, label: ROLE_LABEL[r] }))}
            value={role}
            onChange={setRoleChoice}
          />
        </ModeBox>
      ) : null}
      {mode === "remove" ? (
        <ModeBox title={member.status === "invited" ? "Cancel this invite?" : `Remove ${name}?`} hint="They lose access to this business straight away.">
          <span className="text-sm text-wha-ink-2">Their bookable team profile and past bookings stay as they are.</span>
        </ModeBox>
      ) : null}
      <div className="flex flex-col gap-2">
        <SubHeading>Access</SubHeading>
        <KV k={ROLE_LABEL[member.role]} v={ACCESS[member.role]} />
        {member.status === "invited" && member.invite_expires_at ? (
          <KV k="Invite" v={member.expired ? "Expired" : `Expires ${new Date(member.invite_expires_at).toLocaleDateString("en-AU")}`} />
        ) : null}
      </div>
      {manage && !mode ? (
        <div className="flex flex-wrap gap-2">
          {member.status === "invited" ? (
            <Btn
              size="sm"
              disabled={resend.isPending}
              onClick={() => resend.mutate(member.id, { onSuccess: () => setBanner("Invite sent again."), onError: fail })}>
              Resend invite
            </Btn>
          ) : null}
          {member.status === "active" ? (
            <Btn size="sm" onClick={() => setMode("role")}>
              Change access
            </Btn>
          ) : null}
          <Btn size="sm" variant="danger" onClick={() => setMode("remove")}>
            {member.status === "invited" ? "Cancel invite" : "Remove"}
          </Btn>
        </div>
      ) : null}
    </Drawer>
  );
}

function InviteDrawer({ myRole, onClose }: { myRole: Member["role"]; onClose: () => void }) {
  const { invite } = useMemberMutations();
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [role, setRole] = useState<"admin" | "staff" | null>(myRole === "admin" ? "staff" : null);
  const ok = /^\S+@\S+\.\S+$/.test(email.trim()) && !!role;
  const submit = () =>
    invite.mutate(
      { email: email.trim(), role: role!, ...(name.trim() ? { name: name.trim() } : {}) },
      {
        onSuccess: () => {
          toast.success("Invite sent");
          onClose();
        },
        onError: (e: Error) => toast.error(e.message),
      },
    );
  const input =
    "h-11 rounded-xl border-[1.5px] border-wha-line bg-white px-3 text-sm text-wha-navy outline-none focus:border-wha-blue";
  return (
    <Drawer
      open
      onClose={onClose}
      title="Invite someone"
      avatar={
        <span aria-hidden="true" className="flex h-[52px] w-[52px] shrink-0 items-center justify-center rounded-full bg-wha-ice font-display text-xl font-bold text-wha-navy">
          +
        </span>
      }
      subs={["They get an email and accept in the WHA for Business app"]}
      footer={
        <>
          <Btn onClick={onClose}>Cancel</Btn>
          <Btn variant="primary" disabled={!ok || invite.isPending} onClick={submit}>
            {invite.isPending ? "Sending…" : "Send invite"}
          </Btn>
        </>
      }>
      <ModeBox title="New team member" hint="Staff see only their own calendar and clients.">
        <label className="flex flex-col gap-1.5">
          <span className="text-[13px] font-semibold text-wha-ink-2">Email</span>
          <input type="email" autoComplete="email" required className={input} value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="text-[13px] font-semibold text-wha-ink-2">Name (optional)</span>
          <input type="text" maxLength={80} className={input} value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <ChipChoice
          label="Access"
          options={(myRole === "owner" ? (["admin", "staff"] as const) : (["staff"] as const)).map((r) => ({ value: r, label: ROLE_LABEL[r] }))}
          value={role}
          onChange={setRole}
        />
      </ModeBox>
    </Drawer>
  );
}
