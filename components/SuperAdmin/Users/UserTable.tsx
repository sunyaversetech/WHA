"use client";

import React from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Trash2 } from "lucide-react";
import {
  useBlockBusinessOrUser,
  useDeleteBusinessOrUser,
} from "@/services/super-admin.service";
import { DeleteConfirmDialog } from "@/components/ui/DynamicDeleteButton";
import { USERS_KEY } from "../console/api";
import { Drawer } from "../console/Drawer";
import { businessCity, monthYear, shortDate } from "../console/format";
import type { AdminUser } from "../console/types";
import {
  Avatar,
  Btn,
  EmptyState,
  KV,
  NeedsBackend,
  Pill,
  SectionLabel,
  StatBox,
  Table,
  Td,
  Th,
  THead,
  Tr,
  WhoCell,
  focusRing,
} from "../console/ui";
import { cn } from "@/lib/utils";

const PROVIDER: Record<string, string> = {
  credentials: "Email",
  google: "Google",
  apple: "Apple",
  guest: "Guest checkout",
};

export const userName = (u: AdminUser) =>
  u.name?.trim() || [u.first_name, u.last_name].filter(Boolean).join(" ") || u.email || "Unnamed customer";

function useUserActions() {
  const queryClient = useQueryClient();
  const refresh = () => queryClient.invalidateQueries({ queryKey: USERS_KEY });
  const { mutate: blockUser, isPending: blocking } = useBlockBusinessOrUser();
  const { mutate: deleteUser, isPending: deleting } = useDeleteBusinessOrUser();
  return {
    blocking,
    deleting,
    toggleBlock: (u: AdminUser) =>
      blockUser(
        { id: u._id, isblocked: !u.isblocked },
        {
          onSuccess: () => {
            toast.success(u.isblocked ? "Customer unblocked" : "Customer blocked");
            refresh();
          },
          onError: () => toast.error("Action failed"),
        },
      ),
    remove: (u: AdminUser, after?: () => void) =>
      deleteUser(
        { id: u._id },
        {
          onSuccess: () => {
            toast.success("Customer account deleted");
            refresh();
            after?.();
          },
          onError: () => toast.error("Failed to delete the account"),
        },
      ),
  };
}

export function CustomerDrawer({ user, onClose }: { user: AdminUser | null; onClose: () => void }) {
  const actions = useUserActions();
  if (!user) return null;
  const u = user;
  const name = userName(u);

  return (
    <Drawer
      open
      onClose={onClose}
      title={name}
      badge={u.isblocked ? <Pill tone="navy">Blocked</Pill> : <Pill tone="green">Active</Pill>}
      avatar={<Avatar name={name} src={u.image} size={52} />}
      subtitle={
        <>
          <span>{[u.email, u.phone_number].filter(Boolean).join(" · ")}</span>
          <span>
            {[businessCity(u) !== "—" ? businessCity(u) : null, u.createdAt ? `customer since ${monthYear(u.createdAt)}` : null]
              .filter(Boolean)
              .join(" · ")}
          </span>
        </>
      }
      footer={
        <>
          <Btn onClick={() => actions.toggleBlock(u)} loading={actions.blocking}>
            {u.isblocked ? "Unblock" : "Block"}
          </Btn>
          <Btn variant="primary" onClick={onClose}>
            Done
          </Btn>
        </>
      }>
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <StatBox k="Joined" v={monthYear(u.createdAt)} />
        <StatBox k="Signed in with" v={PROVIDER[u.provider ?? "credentials"] ?? "Email"} />
        <StatBox k="Email" v={u.emailVerified ? "Verified" : "Not verified"} />
        <StatBox k="Marketing" v={u.marketing_opt_in ? "Opted in" : "No"} />
      </div>

      <div className="flex flex-col gap-2">
        <SectionLabel>Account</SectionLabel>
        <KV k="Name">{name}</KV>
        <KV k="Email">{u.email || "—"}</KV>
        <KV k="Phone">{u.phone_number || "—"}</KV>
        <KV k="City">{businessCity(u)}</KV>
        <KV k="Email verified">{u.emailVerified ? shortDate(u.emailVerified) : "No"}</KV>
        <KV k="Joined">{shortDate(u.createdAt)}</KV>
      </div>

      <div className="flex flex-col gap-2">
        <SectionLabel>Admin tools</SectionLabel>
        <DeleteConfirmDialog
          onConfirm={() => actions.remove(u, onClose)}
          text={name}
          isPending={actions.deleting}
          header={
            <button
              type="button"
              className={cn(
                "flex items-center gap-3 rounded-xl border border-[#F3D3D0] bg-white p-3 text-left text-[#B42318] transition-colors hover:bg-[#FEF3F2]",
                focusRing,
              )}>
              <Trash2 aria-hidden="true" size={16} />
              <span className="flex flex-1 flex-col gap-0.5">
                <span className="text-sm font-semibold">Delete account</span>
                <span className="text-xs">Deletes the account and anything it created. Can’t be undone.</span>
              </span>
            </button>
          }
        />
      </div>

      <NeedsBackend>
        Bookings, money spent, WHA points, recent bookings, adjusting points, resending a confirmation, sign-in reset and
        downloading their data are in the design but have no backend yet.
      </NeedsBackend>
    </Drawer>
  );
}

const UserTable = ({ data, onOpen }: { data: AdminUser[]; onOpen: (id: string) => void }) => {
  const actions = useUserActions();
  return (
    <>
      <Table>
        <THead>
          <Th first>Customer</Th>
          <Th>Phone</Th>
          <Th>City</Th>
          <Th>Joined</Th>
          <Th>Signed in with</Th>
          <Th>Status</Th>
          <Th>
            <span className="sr-only">Actions</span>
          </Th>
        </THead>
        <tbody>
          {data.map((u) => (
            <Tr key={u._id} className={u.isblocked ? "opacity-80" : undefined}>
              <Td first>
                <WhoCell name={userName(u)} sub={u.email} src={u.image} />
              </Td>
              <Td>{u.phone_number || "—"}</Td>
              <Td>{businessCity(u)}</Td>
              <Td>{monthYear(u.createdAt)}</Td>
              <Td>{PROVIDER[u.provider ?? "credentials"] ?? "Email"}</Td>
              <Td>{u.isblocked ? <Pill tone="navy">Blocked</Pill> : <Pill tone="green">Active</Pill>}</Td>
              <Td last right>
                <span className="flex justify-end gap-2">
                  <Btn
                    size="sm"
                    variant="ghost"
                    onClick={() => actions.toggleBlock(u)}
                    aria-label={`${u.isblocked ? "Unblock" : "Block"} ${userName(u)}`}>
                    {u.isblocked ? "Unblock" : "Block"}
                  </Btn>
                  <Btn size="sm" onClick={() => onOpen(u._id)} aria-label={`Open ${userName(u)}`}>
                    Open
                  </Btn>
                </span>
              </Td>
            </Tr>
          ))}
        </tbody>
      </Table>
      {data.length === 0 ? <EmptyState>No customers here.</EmptyState> : null}
    </>
  );
};

export default UserTable;
