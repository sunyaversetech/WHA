"use client";

// Add or change one Ask WHA safety rule.

import { useState } from "react";
import { Drawer } from "../console/Drawer";
import { Btn, Field, Notice, inputCls } from "../console/ui";
import { RULE_INSTRUCTION_MAX, RULE_TOPIC_MAX, useRuleMutations, type SafetyRule } from "./api";

export default function RuleDrawer({
  open,
  onClose,
  rule,
  usesModel,
}: {
  open: boolean;
  onClose: () => void;
  /** The rule being changed; null adds a new one. */
  rule: SafetyRule | null;
  usesModel: boolean;
}) {
  const [topic, setTopic] = useState(rule?.topic ?? "");
  const [instruction, setInstruction] = useState(rule?.instruction ?? "");
  const [confirmRemove, setConfirmRemove] = useState(false);
  const { save, remove } = useRuleMutations();
  const busy = save.isPending || remove.isPending;
  const ready = topic.trim().length >= 2 && instruction.trim().length >= 5;
  const failed = save.isError ? save.error : remove.isError ? remove.error : null;

  const footer = confirmRemove ? (
    <>
      <Btn onClick={() => setConfirmRemove(false)} disabled={busy}>
        Back
      </Btn>
      <Btn variant="danger" loading={remove.isPending} onClick={() => rule && remove.mutate(rule.id, { onSuccess: onClose, onError: () => setConfirmRemove(false) })}>
        Remove rule
      </Btn>
    </>
  ) : (
    <>
      {rule ? (
        <Btn variant="ghost" disabled={busy} onClick={() => setConfirmRemove(true)}>
          Remove
        </Btn>
      ) : null}
      <span className="flex-1" />
      <Btn onClick={onClose} disabled={busy}>
        Cancel
      </Btn>
      <Btn
        variant="primary"
        disabled={!ready}
        loading={save.isPending}
        onClick={() => save.mutate({ id: rule?.id, topic: topic.trim(), instruction: instruction.trim() }, { onSuccess: onClose })}>
        {rule ? "Save rule" : "Add rule"}
      </Btn>
    </>
  );

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={rule ? "Change safety rule" : "Add safety rule"}
      subtitle="A topic Ask WHA must handle with care, and what it should do"
      footer={footer}>
      {!usesModel ? (
        <Notice tone="amber">
          Ask WHA doesn’t use an AI model today, so this rule is saved but changes nothing yet. It will be added to the model’s
          instructions when one is connected.
        </Notice>
      ) : null}
      {confirmRemove && rule ? (
        <Notice tone="amber">Remove the rule “{rule.topic}”? This is recorded in the audit log.</Notice>
      ) : (
        <>
          <Field label="Topic" hint={`${topic.length} of ${RULE_TOPIC_MAX} characters. For example: Medical questions`}>
            <input value={topic} maxLength={RULE_TOPIC_MAX} onChange={(e) => setTopic(e.target.value)} className={inputCls} />
          </Field>
          <Field
            label="What Ask WHA should do"
            hint={`${instruction.length} of ${RULE_INSTRUCTION_MAX} characters. Write one plain instruction.`}>
            <textarea
              rows={5}
              value={instruction}
              maxLength={RULE_INSTRUCTION_MAX}
              onChange={(e) => setInstruction(e.target.value)}
              className={inputCls}
            />
          </Field>
        </>
      )}
      {failed ? (
        <p role="alert" className="m-0 text-[13px] font-semibold text-[#B42318]">
          {failed instanceof Error ? failed.message : "That didn’t save."}
        </p>
      ) : null}
    </Drawer>
  );
}
