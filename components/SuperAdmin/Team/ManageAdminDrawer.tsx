"use client";

// One admin: their details, changing their role and removing their access.
// Each change asks for a second click before it is sent.

import { useState } from "react";
import { ago, shortDate } from "../console/format";
import { Drawer } from "../console/Drawer";
import { Avatar, Btn, KV, Notice, Pill, SectionLabel } from "../console/ui";
import { ROLE_LABEL, useChangeRole, useRemoveAdmin, type AdminRole, type TeamAdmin } from "./api";

type Step = "view" | "role" | "remove";

export default function ManageAdminDrawer({
  admin,
  open,
  onClose,
}: {
  admin: TeamAdmin | null;
  open: boolean;
  onClose: () => void;
}) {
  const [step, setStep] = useState<Step>("view");
  const [note, setNote] = useState<string | null>(null);
  const changeRole = useChangeRole();
  const remove = useRemoveAdmin();

  if (!admin) return null;
  const who = admin.name || admin.email;
  const otherRole: AdminRole = admin.role === "super" ? "admin" : "super";
  const busy = changeRole.isPending || remove.isPending;
  const failure = changeRole.error ?? remove.error;

  function back() {
    changeRole.reset();
    remove.reset();
    setStep("view");
  }

  const footer =
    step === "role" ? (
      <>
        <Btn onClick={back} disabled={busy}>
          Back
        </Btn>
        <Btn
          variant="primary"
          loading={changeRole.isPending}
          onClick={() =>
            changeRole.mutate(
              { id: admin!.id, role: otherRole },
              {
                onSuccess: () => {
                  setNote(`${who} is now ${ROLE_LABEL[otherRole]}.`);
                  setStep("view");
                },
              },
            )
          }>
          Make {ROLE_LABEL[otherRole]}
        </Btn>
      </>
    ) : step === "remove" ? (
      <>
        <Btn onClick={back} disabled={busy}>
          Back
        </Btn>
        <Btn variant="danger" loading={remove.isPending} onClick={() => remove.mutate(admin!.id, { onSuccess: onClose })}>
          Remove access
        </Btn>
      </>
    ) : (
      <Btn onClick={onClose}>Close</Btn>
    );

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={who}
      subtitle={admin.email}
      avatar={<Avatar name={who} src={admin.image} size={44} />}
      badge={<Pill tone={admin.role === "super" ? "navy" : "blue"}>{ROLE_LABEL[admin.role]}</Pill>}
      footer={footer}>
      {note ? <Notice tone="green">{note}</Notice> : null}

      {step === "role" ? (
        <Notice tone={otherRole === "admin" ? "amber" : "blue"}>
          {otherRole === "admin"
            ? `Make ${who} an Admin? They will no longer be able to open payouts, fees, rewards, the admin team or platform settings. This applies straight away.`
            : `Make ${who} a Super admin? They will be able to open everything, including payouts, fees, rewards, the admin team and platform settings. This applies straight away.`}
        </Notice>
      ) : step === "remove" ? (
        <Notice tone="amber">
          Remove console access for {who}? They are signed out of the console straight away. Their account is kept as an
          ordinary customer account with the same email and password, so they can still use WHA as a customer. To give
          access back, a developer has to restore it: this email can’t be invited again.
        </Notice>
      ) : (
        <>
          <div>
            <KV k="Email">{admin.email}</KV>
            <KV k="Role">{ROLE_LABEL[admin.role]}</KV>
            <KV k="2-step sign-in">Not available</KV>
            <KV k="Last sign-in">{admin.last_login_at ? `${shortDate(admin.last_login_at)} (${ago(admin.last_login_at)})` : "None recorded"}</KV>
            <KV k="Added">{shortDate(admin.created_at)}</KV>
          </div>
          <SectionLabel>Access</SectionLabel>
          <div className="flex flex-wrap gap-2.5">
            <Btn onClick={() => { setNote(null); setStep("role"); }}>Change to {ROLE_LABEL[otherRole]}</Btn>
            <Btn variant="ghost" className="text-[#B42318]" onClick={() => { setNote(null); setStep("remove"); }}>
              Remove access
            </Btn>
          </div>
        </>
      )}

      {failure ? (
        <p role="alert" className="m-0 text-[13px] font-semibold text-[#B42318]">
          {failure instanceof Error ? failure.message : "That didn’t go through."}
        </p>
      ) : null}
    </Drawer>
  );
}
