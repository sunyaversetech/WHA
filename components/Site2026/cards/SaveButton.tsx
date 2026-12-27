"use client";

import { useSession } from "next-auth/react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useAuthModal } from "@/components/Auth/DialogLogin/use-auth-model";
import { useCreateFavroite, useGetUserFavroite } from "@/services/favroite.service";
import { HeartIcon } from "../icons";

// The heart on a card. Uses the site's existing favourites API (same calls
// as the old cards); signed-out visitors get the sign-in dialog.

type Kind = "Event" | "User" | "Deal";

export default function SaveButton({
  id,
  kind,
  title,
  className = "",
}: {
  id: string;
  kind: Kind;
  title: string;
  className?: string;
}) {
  const { data: session } = useSession();
  const { onOpen } = useAuthModal();
  const queryClient = useQueryClient();
  const { mutate, isPending } = useCreateFavroite();
  const { data: favs } = useGetUserFavroite();

  const lists = (favs?.data ?? {}) as any;
  const list: { _id?: string }[] =
    (kind === "Event" ? lists.events : kind === "Deal" ? lists.deals : lists.business) ?? [];
  const saved = list.some((i) => String(i?._id ?? "") === String(id));

  const toggle = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!session) {
      onOpen();
      return;
    }
    mutate(
      { item_id: id, item_type: kind },
      {
        onSuccess: (msg: any) => {
          toast.success(msg?.message ?? (saved ? "Removed" : "Saved"));
          queryClient.invalidateQueries({ queryKey: ["favroite"] });
        },
        onError: () => toast.error("Couldn’t update your saved list"),
      },
    );
  };

  return (
    <button
      type="button"
      onClick={toggle}
      disabled={isPending}
      aria-pressed={saved}
      aria-label={`${saved ? "Remove" : "Save"} ${title}`}
      className={`s26-heart absolute z-[2] flex items-center justify-center rounded-full border-0 bg-white/95 text-wha-navy shadow-[0_6px_18px_rgba(5,30,58,0.15)] backdrop-blur-[8px] disabled:opacity-60 ${className}`}>
      <HeartIcon filled={saved} />
    </button>
  );
}
