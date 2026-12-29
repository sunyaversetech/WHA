"use client";

// "Invite admin": name, email and role. The new admin gets an email telling
// them how to choose their own password; nobody here sees or sets it.

import { useState } from "react";
import { Drawer } from "../console/Drawer";
import { Btn, ChoiceChips, Field, Notice, inputCls } from "../console/ui";
import { ROLE_LABEL, useInviteAdmin, type AdminRole, type InviteResult } from "./api";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function InviteDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<AdminRole | null>(null);
  const [done, setDone] = useState<InviteResult | null>(null);
  const invite = useInviteAdmin();

  const cleanName = name.trim();
  const cleanEmail = email.trim().toLowerCase();
  const problem =
    cleanName.length < 2
      ? "Enter the person’s name."
      : !EMAIL.test(cleanEmail)
        ? "Enter a valid email address."
        : !role
          ? "Choose a role."
          : null;

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (problem || !role || invite.isPending) return;
    invite.mutate({ name: cleanName, email: cleanEmail, role }, { onSuccess: setDone });
  }

  const footer = done ? (
    <Btn variant="primary" onClick={onClose}>
      Done
    </Btn>
  ) : (
    <>
      <Btn onClick={onClose} disabled={invite.isPending}>
        Cancel
      </Btn>
      <Btn variant="primary" type="submit" form="invite-admin-form" loading={invite.isPending} disabled={!!problem}>
        Send invite
      </Btn>
    </>
  );

  return (
    <Drawer open={open} onClose={onClose} title="Invite admin" subtitle="Give someone access to this console" footer={footer}>
      {done ? (
        <>
          <Notice tone={done.email_sent ? "green" : "amber"}>
            {done.email_sent
              ? `${done.data.name || done.data.email} has been added as ${ROLE_LABEL[done.data.role]}. We emailed ${done.data.email} with how to choose a password and sign in.`
              : `${done.data.name || done.data.email} has been added as ${ROLE_LABEL[done.data.role]}, but the invite email could not be sent.`}
          </Notice>
          {!done.email_sent ? (
            <p className="m-0 text-sm leading-6 text-wha-ink-2">
              Ask them to open the business log in page, choose “Forgot password?”, and enter {done.data.email}. They’ll get a
              code by email and can then choose a password and sign in.
            </p>
          ) : null}
        </>
      ) : (
        <form id="invite-admin-form" onSubmit={submit} className="flex flex-col gap-4">
          <Field label="Name">
            <input value={name} maxLength={80} autoComplete="off" onChange={(e) => setName(e.target.value)} className={inputCls} />
          </Field>
          <Field label="Email" hint="Must not already have a WHA account of any kind (customer or business).">
            <input
              type="email"
              value={email}
              maxLength={254}
              autoComplete="off"
              onChange={(e) => setEmail(e.target.value)}
              className={inputCls}
            />
          </Field>
          <ChoiceChips<AdminRole>
            label="Role"
            options={[
              { value: "admin", label: ROLE_LABEL.admin },
              { value: "super", label: ROLE_LABEL.super },
            ]}
            value={role}
            onChange={setRole}
          />
          <p className="m-0 text-[13px] leading-5 text-wha-ink-2">
            {role === "super"
              ? "A super admin can open everything, including payouts, fees, rewards, this team page and platform settings."
              : role === "admin"
                ? "An admin can run day-to-day operations but can’t open payouts, fees, rewards, this team page or platform settings."
                : "Admin is the limited role. Super admin can open everything."}
          </p>
          <p className="m-0 text-[13px] leading-5 text-wha-muted">
            They choose their own password: the email sends them to the “Forgot password” page, which emails them a code. You
            won’t see their password.
          </p>
          {invite.isError ? (
            <p role="alert" className="m-0 text-[13px] font-semibold text-[#B42318]">
              {invite.error instanceof Error ? invite.error.message : "The invite didn’t go through."}
            </p>
          ) : null}
        </form>
      )}
    </Drawer>
  );
}
