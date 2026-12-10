import mongoose from "mongoose";
import Favorite from "@/server/models/Favroite.model";
import { getAuthUserDetailed } from "./getAuthUser";

// What the viewer has saved, for What's On cards (the feed itself is shared
// and cached, so this is added per request). Signed out: nothing is saved.

export async function viewerSaved(req: Request): Promise<Set<string>> {
  if (!/^Bearer\s+\S/i.test(req.headers.get("authorization") ?? "")) return new Set();
  const auth = await getAuthUserDetailed(req).catch(() => null);
  if (!auth?.user) return new Set();
  const favs = await Favorite.find({ user_id: new mongoose.Types.ObjectId(auth.user.id) }).select("item_id").limit(5000).lean<any[]>();
  return new Set(favs.map((f) => String(f.item_id)));
}

const mark = (card: any, saved: Set<string>) => (card && typeof card === "object" && card.id ? { ...card, saved: saved.has(String(card.id)) } : card);

/** A copy of the feed with `saved` on every card (collection tiles aren't cards). */
export function markFeed<T extends { blocks: any[] }>(feed: T, saved: Set<string>): T {
  return {
    ...feed,
    blocks: feed.blocks.map((b) => (b.type === "collections" ? b : { ...b, items: (b.items ?? []).map((c: any) => mark(c, saved)) })),
  };
}

export function markCards<T>(cards: T[], saved: Set<string>): T[] {
  return cards.map((c) => mark(c, saved));
}
